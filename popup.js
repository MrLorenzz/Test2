// Popup script for SubSpace Minker V1
class PopupController {
  constructor() {
    this.currentLanguage = null;
    this.isEnabled = null;
    this.activeTab = 'english';
    
    this.init();
  }

  async init() {
    // Initialize async data
    this.currentLanguage = await WordStorage.getCurrentLanguage();
    this.isEnabled = await WordStorage.isExtensionEnabled();
    this.isWebModeEnabled = await WordStorage.isWebModeEnabled();
    
    this.setupEventListeners();
    this.updateUI();
    this.loadWordLists();
    
    // Set the active tab based on current language
    if (this.currentLanguage === WordStorage.LANGUAGES.IT) {
      this.switchTab('italian');
    } else {
      this.switchTab('english');
    }
    
    // Listen for messages from content script
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type === 'WORDS_UPDATED') {
        console.log('Received WORDS_UPDATED message');
        this.loadWordLists();
      }
    });
    
    // Listen for chrome storage changes
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'local') {
        for (let key in changes) {
          if (key.includes('subspace_known_words') || key.includes('subspace_ignored_words')) {
            console.log('Chrome storage changed, reloading word lists');
            this.loadWordLists();
            break;
          }
        }
      }
    });
  }

  setupEventListeners() {
    // Extension toggle (Pop Corn Mode)
    const toggleSwitch = document.getElementById('extensionToggle');
    const toggleLabel = document.querySelector('.toggle-label');
    
    toggleSwitch.addEventListener('change', async (e) => {
      this.isEnabled = e.target.checked;
      await WordStorage.setExtensionEnabled(this.isEnabled);
      toggleLabel.textContent = this.isEnabled ? 'ON' : 'OFF';
      
      // Notify content script
      chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        chrome.tabs.sendMessage(tabs[0].id, {
          type: 'EXTENSION_TOGGLED',
          enabled: this.isEnabled
        });
      });
    });

    // Web Mode toggle (Inmersion Web)
    const webModeToggle = document.getElementById('webModeToggle');
    const webToggleLabel = document.querySelector('.toggle-label-web');
    
    webModeToggle.addEventListener('change', async (e) => {
      this.isWebModeEnabled = e.target.checked;
      await WordStorage.setWebModeEnabled(this.isWebModeEnabled);
      webToggleLabel.textContent = this.isWebModeEnabled ? 'ON' : 'OFF';
      webToggleLabel.style.color = this.isWebModeEnabled ? 'var(--accent-mint)' : 'var(--text-secondary)';
      webToggleLabel.style.textShadow = this.isWebModeEnabled ? '0 0 8px rgba(209, 245, 240, 0.4)' : 'none';
      
      // Notify content script
      chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        chrome.tabs.sendMessage(tabs[0].id, {
          type: 'WEB_MODE_TOGGLED',
          enabled: this.isWebModeEnabled
        });
      });
    });

    // Language selection buttons
    const languageButtons = document.querySelectorAll('.language-btn');
    languageButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const language = btn.dataset.language;
        this.setCurrentLanguage(language);
      });
    });

    // Tab navigation
    const tabButtons = document.querySelectorAll('.tab-btn');
    tabButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        this.switchTab(tab);
      });
    });

    // Clear all buttons
    document.getElementById('clearEnglish').addEventListener('click', () => {
      this.clearAllWords('english');
    });
    
    document.getElementById('clearItalian').addEventListener('click', () => {
      this.clearAllWords('italian');
    });

    // Export button
    document.getElementById('exportBtn').addEventListener('click', () => {
      this.exportWords();
    });

    // Import button and file input
    const importBtn = document.getElementById('importBtn');
    const importFile = document.getElementById('importFile');
    
    importBtn.addEventListener('click', () => {
      importFile.click();
    });

    importFile.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        this.importWords(file);
        importFile.value = '';
      }
    });
  }

  updateUI() {
    // Update extension toggle switch (Pop Corn Mode)
    const toggleSwitch = document.getElementById('extensionToggle');
    const toggleLabel = document.querySelector('.toggle-label');
    toggleSwitch.checked = this.isEnabled;
    toggleLabel.textContent = this.isEnabled ? 'ON' : 'OFF';

    // Update web mode toggle switch (Inmersion Web)
    const webModeToggle = document.getElementById('webModeToggle');
    const webToggleLabel = document.querySelector('.toggle-label-web');
    webModeToggle.checked = this.isWebModeEnabled;
    webToggleLabel.textContent = this.isWebModeEnabled ? 'ON' : 'OFF';
    webToggleLabel.style.color = this.isWebModeEnabled ? 'var(--accent-mint)' : 'var(--text-secondary)';
    webToggleLabel.style.textShadow = this.isWebModeEnabled ? '0 0 8px rgba(209, 245, 240, 0.4)' : 'none';

    // Update language buttons
    this.updateLanguageButtons();
  }

  updateLanguageButtons() {
    const englishBtn = document.getElementById('englishBtn');
    const italianBtn = document.getElementById('italianBtn');
    
    // Reset classes
    englishBtn.classList.remove('active');
    italianBtn.classList.remove('active');
    
    // Update flag images and add active class
    if (this.currentLanguage === WordStorage.LANGUAGES.EN) {
      englishBtn.classList.add('active');
      englishBtn.querySelector('img').src = 'assets/flag-en.png';
      italianBtn.querySelector('img').src = 'assets/flag-it-off.png';
    } else {
      italianBtn.classList.add('active');
      italianBtn.querySelector('img').src = 'assets/flag-it.png';
      englishBtn.querySelector('img').src = 'assets/flag-en-off.png';
    }
  }

  async setCurrentLanguage(language) {
    this.currentLanguage = language;
    await WordStorage.setCurrentLanguage(language);
    this.updateLanguageButtons();
    
    console.log(`Language changed to: ${language}`);
    
    // Notify content script of language change
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.sendMessage(tabs[0].id, {
          type: 'LANGUAGE_CHANGED',
          language: language
        }).catch((error) => {
          console.log('Could not send message to content script:', error);
        });
      }
    });
    
    // Reload word lists to show the correct language
    this.loadWordLists();
  }

  switchTab(tabName) {
    this.activeTab = tabName;
    
    // Update tab buttons
    const tabButtons = document.querySelectorAll('.tab-btn');
    tabButtons.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    
    // Update tab panes
    const tabPanes = document.querySelectorAll('.tab-pane');
    tabPanes.forEach(pane => {
      pane.classList.toggle('active', pane.id === `${tabName}Tab`);
    });
  }

  loadWordLists() {
    this.loadWordsForLanguage('english');
    this.loadWordsForLanguage('italian');
  }

  async loadWordsForLanguage(language) {
    console.log(`Loading words for language: ${language}`);
    
    // Map language names to storage language codes
    const languageCode = language === 'english' ? WordStorage.LANGUAGES.EN : WordStorage.LANGUAGES.IT;
    const words = await WordStorage.getKnownWords(languageCode);
    console.log(`Found ${words.length} words for ${language} (${languageCode}):`, words);
    
    const container = document.getElementById(`${language}Words`);
    const counter = document.getElementById(`${language}Count`);
    
    if (!container || !counter) {
      console.error(`Container or counter not found for language: ${language}`);
      return;
    }
    
    // Update counter
    counter.textContent = `${words.length} word${words.length !== 1 ? 's' : ''}`;
    
    // Clear container
    container.innerHTML = '';
    
    if (words.length === 0) {
      container.innerHTML = '<div class="empty-state">No words saved yet</div>';
      return;
    }
    
    // Create word items
    words.forEach(word => {
      const wordItem = document.createElement('div');
      wordItem.className = 'word-item';
      wordItem.innerHTML = `
        <span class="word-text">${word}</span>
        <button class="delete-word-btn" data-word="${word}" data-language="${languageCode}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
      `;
      
      // Add delete functionality
      const deleteBtn = wordItem.querySelector('.delete-word-btn');
      deleteBtn.addEventListener('click', () => {
        this.deleteWord(word, languageCode);
      });
      
      container.appendChild(wordItem);
    });
  }

  async deleteWord(word, languageCode) {
    await WordStorage.removeKnownWord(word, languageCode);
    
    // Reload the correct display language
    const displayLanguage = languageCode === WordStorage.LANGUAGES.EN ? 'english' : 'italian';
    this.loadWordsForLanguage(displayLanguage);
    
    // Notify content script to update highlights only if it's the current language
    if (languageCode === this.currentLanguage) {
      chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        if (tabs[0]) {
          chrome.tabs.sendMessage(tabs[0].id, {
            type: 'LANGUAGE_CHANGED',
            language: this.currentLanguage
          }).catch((error) => {
            console.log('Could not send message to content script:', error);
          });
        }
      });
    }
  }

  async clearAllWords(language) {
    const languageCode = language === 'english' ? WordStorage.LANGUAGES.EN : WordStorage.LANGUAGES.IT;
    
    if (confirm(`Are you sure you want to clear all ${language} words?`)) {
      await WordStorage.clearKnownWords(languageCode);
      this.loadWordsForLanguage(language);
      
      // Notify content script to update highlights only if it's the current language
      if (languageCode === this.currentLanguage) {
        chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
          if (tabs[0]) {
            chrome.tabs.sendMessage(tabs[0].id, {
              type: 'LANGUAGE_CHANGED',
              language: this.currentLanguage
            }).catch((error) => {
              console.log('Could not send message to content script:', error);
            });
          }
        });
      }
    }
  }

  async exportWords() {
    try {
      const englishKnown = await WordStorage.getKnownWords(WordStorage.LANGUAGES.EN);
      const italianKnown = await WordStorage.getKnownWords(WordStorage.LANGUAGES.IT);
      const englishIgnored = await WordStorage.getIgnoredWords(WordStorage.LANGUAGES.EN);
      const italianIgnored = await WordStorage.getIgnoredWords(WordStorage.LANGUAGES.IT);

      const exportData = {
        version: 1,
        exportDate: new Date().toISOString(),
        words: {
          english: {
            known: englishKnown,
            ignored: englishIgnored
          },
          italian: {
            known: italianKnown,
            ignored: italianIgnored
          }
        }
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `subspace-minker-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      alert('Words exported successfully!');
    } catch (error) {
      console.error('Export error:', error);
      alert('Error exporting words. Check console for details.');
    }
  }

  async importWords(file) {
    try {
      const text = await file.text();
      let importData;
      
      try {
        importData = JSON.parse(text);
      } catch (e) {
        throw new Error('Invalid JSON format');
      }

      if (!importData.words || typeof importData.words !== 'object') {
        throw new Error('Invalid backup file format - missing words data');
      }

      const { words } = importData;
      let stats = { englishKnown: 0, englishIgnored: 0, italianKnown: 0, italianIgnored: 0 };

      if (words.english && typeof words.english === 'object') {
        if (words.english.known && Array.isArray(words.english.known)) {
          const validWords = words.english.known.filter(w => typeof w === 'string' && w.trim());
          const existingEnglish = await WordStorage.getKnownWords(WordStorage.LANGUAGES.EN);
          const merged = [...new Set([...existingEnglish, ...validWords.map(w => w.toLowerCase().trim())])];
          stats.englishKnown = merged.length - existingEnglish.length;
          await chrome.storage.local.set({ [WordStorage.STORAGE_KEYS.KNOWN_WORDS_EN]: merged });
          localStorage.setItem(WordStorage.STORAGE_KEYS.KNOWN_WORDS_EN, JSON.stringify(merged));
        }
        if (words.english.ignored && Array.isArray(words.english.ignored)) {
          const validWords = words.english.ignored.filter(w => typeof w === 'string' && w.trim());
          const existingIgnored = await WordStorage.getIgnoredWords(WordStorage.LANGUAGES.EN);
          const merged = [...new Set([...existingIgnored, ...validWords.map(w => w.toLowerCase().trim())])];
          stats.englishIgnored = merged.length - existingIgnored.length;
          await chrome.storage.local.set({ [WordStorage.STORAGE_KEYS.IGNORED_WORDS_EN]: merged });
          localStorage.setItem(WordStorage.STORAGE_KEYS.IGNORED_WORDS_EN, JSON.stringify(merged));
        }
      }

      if (words.italian && typeof words.italian === 'object') {
        if (words.italian.known && Array.isArray(words.italian.known)) {
          const validWords = words.italian.known.filter(w => typeof w === 'string' && w.trim());
          const existingItalian = await WordStorage.getKnownWords(WordStorage.LANGUAGES.IT);
          const merged = [...new Set([...existingItalian, ...validWords.map(w => w.toLowerCase().trim())])];
          stats.italianKnown = merged.length - existingItalian.length;
          await chrome.storage.local.set({ [WordStorage.STORAGE_KEYS.KNOWN_WORDS_IT]: merged });
          localStorage.setItem(WordStorage.STORAGE_KEYS.KNOWN_WORDS_IT, JSON.stringify(merged));
        }
        if (words.italian.ignored && Array.isArray(words.italian.ignored)) {
          const validWords = words.italian.ignored.filter(w => typeof w === 'string' && w.trim());
          const existingIgnored = await WordStorage.getIgnoredWords(WordStorage.LANGUAGES.IT);
          const merged = [...new Set([...existingIgnored, ...validWords.map(w => w.toLowerCase().trim())])];
          stats.italianIgnored = merged.length - existingIgnored.length;
          await chrome.storage.local.set({ [WordStorage.STORAGE_KEYS.IGNORED_WORDS_IT]: merged });
          localStorage.setItem(WordStorage.STORAGE_KEYS.IGNORED_WORDS_IT, JSON.stringify(merged));
        }
      }

      this.loadWordLists();
      
      const totalAdded = stats.englishKnown + stats.englishIgnored + stats.italianKnown + stats.italianIgnored;
      if (totalAdded > 0) {
        alert(`Import complete!\n\nNew words added:\n- English known: ${stats.englishKnown}\n- English ignored: ${stats.englishIgnored}\n- Italian known: ${stats.italianKnown}\n- Italian ignored: ${stats.italianIgnored}`);
      } else {
        alert('Import complete! All words were already in your lists (no duplicates added).');
      }
    } catch (error) {
      console.error('Import error:', error);
      alert(`Error importing words: ${error.message}\n\nMake sure the file is a valid SubSpace Minker backup.`);
    }
  }
}

// Initialize popup when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new PopupController();
});
