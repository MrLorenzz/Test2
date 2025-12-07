
// Content script for SubSpace Minker V1
class SubSpaceMinker {
  constructor() {
    this.observer = null;
    this.webObserver = null;
    this.shadowObservers = [];
    this.observedShadowRoots = new WeakSet();
    this.contextMenu = null;
    this.currentWord = null;
    this.isEnabled = WordStorage.isExtensionEnabledSync();
    this.isWebModeEnabled = WordStorage.isWebModeEnabledSync();
    this.isShiftPressed = false;
    this.processedWebElements = new WeakSet();
    this.init();
  }

  isASBPlayerElement(element) {
    if (!element) return false;
    const tagName = element.tagName ? element.tagName.toLowerCase() : '';
    const className = element.classList ? element.classList.toString().toLowerCase() : '';
    const id = element.id ? element.id.toLowerCase() : '';
    return tagName.includes('asbplayer') || className.includes('asbplayer') || id.includes('asbplayer');
  }

  getASBPlayerShadowRoots() {
    const shadowRoots = [];
    const asbElements = document.querySelectorAll('[class*="asbplayer"], [id*="asbplayer"]');
    
    asbElements.forEach(el => {
      if (el.shadowRoot) {
        shadowRoots.push(el.shadowRoot);
      }
    });
    
    return shadowRoots;
  }

  findASBPlayerElements() {
    const elements = [];
    const asbSelectors = [
      '[class*="asbplayer"]',
      '[id*="asbplayer"]',
      '[data-asbplayer]'
    ];
    
    for (const selector of asbSelectors) {
      try {
        const found = document.querySelectorAll(selector);
        elements.push(...found);
      } catch (e) {}
    }
    
    return elements;
  }

  observeASBPlayerShadowRoot(shadowRoot) {
    if (this.observedShadowRoots.has(shadowRoot)) return;
    
    const observer = new MutationObserver((mutations) => {
      if (!this.isEnabled) return;
      
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            this.processSubtitleElement(node);
            const subtitles = node.querySelectorAll ? node.querySelectorAll('[class*="subtitle"], [class*="caption"]') : [];
            subtitles.forEach(el => this.processSubtitleElement(el));
          }
        });
      });
    });
    
    observer.observe(shadowRoot, {
      childList: true,
      subtree: true
    });
    
    this.shadowObservers.push(observer);
    this.observedShadowRoots.add(shadowRoot);
  }

  setupShadowDOMObservers() {
    const mainObserver = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE && this.isASBPlayerElement(node)) {
            if (node.shadowRoot) {
              this.observeASBPlayerShadowRoot(node.shadowRoot);
              this.scanASBPlayerShadowRoot(node.shadowRoot);
            }
          }
        });
      });
    });
    
    mainObserver.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
    
    this.shadowObservers.push(mainObserver);
  }

  scanASBPlayerShadowRoot(shadowRoot) {
    if (!this.isEnabled) return;
    
    const subtitleSelectors = [
      '.asbplayer-subtitles',
      '[class*="subtitle"]',
      '[class*="caption"]'
    ];
    
    for (const selector of subtitleSelectors) {
      try {
        const elements = shadowRoot.querySelectorAll(selector);
        elements.forEach(element => {
          if (!element.querySelector('.subspace-word')) {
            this.processSubtitleElement(element);
          }
        });
      } catch (e) {}
    }
  }

  async init() {
    // Sync data from extension storage to localStorage
    await WordStorage.syncToLocalStorage();
    
    if (this.isEnabled) {
      this.setupMutationObserver();
      this.setupShadowDOMObservers();
      this.scanExistingSubtitles();
    }

    if (this.isWebModeEnabled) {
      this.setupWebModeObserver();
      this.scanExistingWebContent();
    }

    this.setupContextMenu();
    this.setupShiftHoverFunctionality();

    // Listen for storage changes
    window.addEventListener('storage', (e) => {
      if (e.key === WordStorage.STORAGE_KEYS.EXTENSION_ENABLED) {
        this.isEnabled = WordStorage.isExtensionEnabledSync();
        if (this.isEnabled) {
          this.setupMutationObserver();
          this.scanExistingSubtitles();
        } else {
          this.removeAllHighlights('subtitle');
          if (this.observer) {
            this.observer.disconnect();
          }
        }
      } else if (e.key === WordStorage.STORAGE_KEYS.WEB_MODE_ENABLED) {
        this.isWebModeEnabled = WordStorage.isWebModeEnabledSync();
        if (this.isWebModeEnabled) {
          this.setupWebModeObserver();
          this.scanExistingWebContent();
        } else {
          this.removeAllHighlights('web');
          if (this.webObserver) {
            this.webObserver.disconnect();
          }
        }
      } else if (e.key === WordStorage.STORAGE_KEYS.CURRENT_LANGUAGE) {
        if (this.isEnabled) this.scanExistingSubtitles();
        if (this.isWebModeEnabled) this.scanExistingWebContent();
      }
    });

    // Listen for chrome storage changes and sync to localStorage
    chrome.storage.onChanged.addListener(async (changes, namespace) => {
      if (namespace === 'local') {
        // Sync any changed extension storage to localStorage
        await WordStorage.syncToLocalStorage();
        
        // Re-scan if word data changed
        for (let key in changes) {
          if (key.includes('subspace_known_words') || key.includes('subspace_ignored_words') || 
              key === WordStorage.STORAGE_KEYS.CURRENT_LANGUAGE || 
              key === WordStorage.STORAGE_KEYS.EXTENSION_ENABLED ||
              key === WordStorage.STORAGE_KEYS.WEB_MODE_ENABLED) {
            this.isEnabled = WordStorage.isExtensionEnabledSync();
            this.isWebModeEnabled = WordStorage.isWebModeEnabledSync();
            
            if (this.isEnabled) {
              this.scanExistingSubtitles();
            } else {
              this.removeAllHighlights('subtitle');
            }
            
            if (this.isWebModeEnabled) {
              this.scanExistingWebContent();
            } else {
              this.removeAllHighlights('web');
            }
            break;
          }
        }
      }
    });
  }

  setupMutationObserver() {
    if (this.observer) {
      this.observer.disconnect();
    }

    this.observer = new MutationObserver((mutations) => {
      if (!this.isEnabled) return;

      // Process changes immediately without any delay
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            // Check if the added node or its children contain ASB Player subtitles
            const subtitleElements = this.findSubtitleElements(node);
            subtitleElements.forEach(element => this.processSubtitleElement(element));
          }
        });
      });
    });

    // Observe the entire document for changes
    this.observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style']
    });

    // Enhanced fullscreen detection with immediate processing
    const handleFullscreenChange = () => {
      // Immediate scan without delays
      this.scanExistingSubtitles();
      // Quick backup scan
      setTimeout(() => this.scanExistingSubtitles(), 100);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('msfullscreenchange', handleFullscreenChange);

    // Also listen for video player events
    document.addEventListener('loadeddata', handleFullscreenChange, true);
    document.addEventListener('canplay', handleFullscreenChange, true);

    // Periodic scans for subtitle detection (balanced for performance)
    this.periodicScanInterval = setInterval(() => {
      if (this.isEnabled) {
        this.scanExistingSubtitles();
      }
    }, 500); // Balanced periodic scans
  }

  findSubtitleElements(root) {
    const elements = [];

    // Find elements with ASB Player subtitle class
    if (root.classList && root.classList.contains('asbplayer-subtitles')) {
      elements.push(root);
    }

    // Check if root has asbplayer in class name
    if (root.classList && root.classList.toString().toLowerCase().includes('asbplayer')) {
      elements.push(root);
    }

    // Find child elements with ASB Player subtitle class
    if (root.querySelectorAll) {
      const subtitleContainers = root.querySelectorAll('.asbplayer-subtitles, [class*="asbplayer"]');
      subtitleContainers.forEach(container => elements.push(container));
    }

    // Check for ASB Player shadow root in the node itself
    if (root.shadowRoot && this.isASBPlayerElement(root)) {
      const shadowElements = this.findSubtitleElements(root.shadowRoot);
      elements.push(...shadowElements);
      this.observeASBPlayerShadowRoot(root.shadowRoot);
    }

    // Also look for other common subtitle selectors
    const additionalSelectors = [
      '[class*="subtitle"]',
      '[class*="caption"]',
      '[id*="subtitle"]',
      '[id*="caption"]',
      'video + div',
      '.video-subtitle',
      '.player-subtitle'
    ];

    additionalSelectors.forEach(selector => {
      try {
        const foundElements = root.querySelectorAll ? root.querySelectorAll(selector) : [];
        foundElements.forEach(el => {
          if (el.textContent && el.textContent.trim().length > 0 && 
              !elements.includes(el) && this.looksLikeSubtitle(el)) {
            elements.push(el);
          }
        });
      } catch (e) {}
    });

    return elements;
  }

  looksLikeSubtitle(element) {
    const text = element.textContent.trim();
    
    // Check if element has subtitle-like characteristics
    if (text.length === 0 || text.length > 500) return false;
    
    const classString = element.classList ? element.classList.toString().toLowerCase() : '';
    const idString = element.id ? element.id.toLowerCase() : '';
    
    // Check for ASB Player specific patterns
    if (classString.includes('asbplayer') || idString.includes('asbplayer')) {
      return true;
    }
    
    // Check for subtitle/caption patterns
    if (classString.includes('subtitle') || classString.includes('caption') ||
        idString.includes('subtitle') || idString.includes('caption')) {
      return true;
    }
    
    // Check for position-based subtitle detection
    try {
      const style = window.getComputedStyle(element);
      if (style.position === 'absolute' || style.position === 'fixed') {
        return true;
      }
    } catch (e) {}
    
    // Check if near a video element
    try {
      if (element.closest('video') !== null) {
        return true;
      }
    } catch (e) {}
    
    // Check if inside a shadow root (likely ASB Player overlay)
    try {
      let parent = element;
      while (parent) {
        if (parent.host) {
          // Element is inside a shadow root
          const hostTag = parent.host.tagName ? parent.host.tagName.toLowerCase() : '';
          if (hostTag.includes('asbplayer') || 
              (parent.host.classList && parent.host.classList.toString().toLowerCase().includes('asbplayer'))) {
            return true;
          }
        }
        parent = parent.parentNode;
      }
    } catch (e) {}
    
    return false;
  }

  scanExistingSubtitles() {
    if (!this.isEnabled) return;

    // Primary ASB Player subtitle detection in main document
    const asbSubtitles = document.querySelectorAll('.asbplayer-subtitles');
    asbSubtitles.forEach(element => this.processSubtitleElement(element));

    // Search for ASB Player custom elements and their shadow roots
    const asbPlayerElements = this.findASBPlayerElements();
    asbPlayerElements.forEach(element => {
      if (this.looksLikeSubtitle(element) && !element.querySelector('.subspace-word')) {
        this.processSubtitleElement(element);
      }
      if (element.shadowRoot) {
        this.scanASBPlayerShadowRoot(element.shadowRoot);
        this.observeASBPlayerShadowRoot(element.shadowRoot);
      }
    });

    // Scan ASB Player shadow roots only
    const asbShadowRoots = this.getASBPlayerShadowRoots();
    asbShadowRoots.forEach(shadowRoot => {
      this.scanASBPlayerShadowRoot(shadowRoot);
      this.observeASBPlayerShadowRoot(shadowRoot);
    });

    // Backup detection for other subtitle formats in main document only
    const allSubtitleSelectors = [
      '.asbplayer-subtitles',
      '[class*="subtitle"]',
      '[class*="caption"]',
      '[id*="subtitle"]',
      '[id*="caption"]',
      '[class*="asbplayer"]'
    ];

    allSubtitleSelectors.forEach(selector => {
      try {
        const elements = document.querySelectorAll(selector);
        elements.forEach(element => {
          if (this.looksLikeSubtitle(element) && !element.querySelector('.subspace-word')) {
            this.processSubtitleElement(element);
          }
        });
      } catch (e) {}
    });

    console.log('SubSpace Minker: Scanned for subtitles');
  }

  setupWebModeObserver() {
    if (this.webObserver) {
      this.webObserver.disconnect();
    }

    // Use a throttled approach to prevent overwhelming the browser
    let mutationTimeout = null;
    
    this.webObserver = new MutationObserver((mutations) => {
      if (!this.isWebModeEnabled) return;

      // Clear existing timeout
      if (mutationTimeout) {
        clearTimeout(mutationTimeout);
      }

      // Throttle mutations to prevent crashes
      mutationTimeout = setTimeout(() => {
        let processedInBatch = 0;
        const maxProcessInBatch = 5; // Reduced batch size

        for (const mutation of mutations) {
          if (processedInBatch >= maxProcessInBatch) break;
          
          for (const node of mutation.addedNodes) {
            if (processedInBatch >= maxProcessInBatch) break;
            
            if (node.nodeType === Node.ELEMENT_NODE) {
              // More selective processing - focus on content elements
              const relevantElements = node.querySelectorAll ? 
                node.querySelectorAll('p, [class*="comment"], .description, .content') : [];
              
              for (const element of relevantElements) {
                if (processedInBatch >= maxProcessInBatch) break;
                
                // Apply same filtering as scanExistingWebContent
                if (!this.isNavigationContent(element, element.textContent) &&
                    !this.isListTitle(element) &&
                    !this.processedWebElements.has(element)) {
                  this.processWebElement(element);
                  processedInBatch++;
                }
              }
            }
          }
        }
      }, 1000); // Increased wait time for better stability
    });

    this.webObserver.observe(document.body, {
      childList: true,
      subtree: true
    });

    // Less frequent periodic scan for better performance
    this.webPeriodicScanInterval = setInterval(() => {
      if (this.isWebModeEnabled) {
        this.scanExistingWebContent();
      }
    }, 8000); // Increased to 8 seconds for better performance
  }

  scanExistingWebContent() {
    if (!this.isWebModeEnabled) return;

    // Skip certain elements that shouldn't be processed
    const skipSelectors = [
      'script', 'style', 'nav', 'header', 'footer', 
      '.asbplayer-subtitles', '[class*="subtitle"]', '[class*="caption"]',
      'button', 'input', 'select', 'textarea', 'form'
    ];

    // Much broader selection to catch more content like before
    const allSelectors = [
      'p', 'span', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'td', 'th', 'li', 'a', 'article', 'section'
    ];

    let allElements = [];
    
    // Get all text-containing elements
    allSelectors.forEach(selector => {
      try {
        const elements = document.querySelectorAll(selector);
        allElements.push(...elements);
      } catch (e) {
        // Ignore selector errors
      }
    });
    
    // Process more elements like before but with some limits
    let processedCount = 0;
    const maxElements = 80; // Increased limit but still controlled
    
    for (const element of allElements) {
      if (processedCount >= maxElements) break;
      
      // Skip if element matches skip selectors
      if (skipSelectors.some(selector => {
        try {
          return element.matches(selector) || element.closest(selector);
        } catch (e) {
          return false;
        }
      })) continue;
      
      // Skip if already processed
      if (this.processedWebElements.has(element)) continue;
      
      // Skip if element is part of subtitle system
      if (element.closest('.asbplayer-subtitles') || 
          element.querySelector('.subspace-word')) continue;

      // Less restrictive text content filtering
      const text = element.textContent?.trim();
      if (!text || text.length < 5 || text.length > 1000) continue;

      // Skip if element has too many child elements (likely a container)
      if (element.children.length > 10) continue;

      // Skip if element is too deeply nested (but more permissive)
      if (this.getElementDepth(element) > 20) continue;

      // Check if element has direct text content or simple text children
      const hasTextContent = Array.from(element.childNodes).some(node => 
        node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 3
      );

      // Also process elements that are simple text containers
      const isSimpleTextContainer = element.children.length <= 2 && 
        element.textContent.trim().length > 10 &&
        !element.querySelector('img, video, audio, canvas, svg');

      if (hasTextContent || isSimpleTextContainer) {
        this.processWebElement(element);
        processedCount++;
      }
    }

    console.log(`SubSpace Minker: Processed ${processedCount} web elements`);
  }

  isNavigationContent(element, text) {
    // Check if text seems like navigation content
    const navIndicators = [
      'subscribe', 'follow', 'share', 'like', 'views',
      'ago', 'minutes', 'hours', 'days', 'weeks',
      'watch', 'playlist', 'channel', 'trending'
    ];
    
    const lowercaseText = text.toLowerCase();
    const hasNavIndicators = navIndicators.some(indicator => 
      lowercaseText.includes(indicator)
    );
    
    // Check if element is in a navigation context
    const parentClasses = element.parentElement?.className?.toLowerCase() || '';
    const elementClasses = element.className?.toLowerCase() || '';
    
    const isInNavContext = [parentClasses, elementClasses].some(classes =>
      ['nav', 'menu', 'header', 'footer', 'sidebar', 'meta'].some(keyword =>
        classes.includes(keyword)
      )
    );
    
    return hasNavIndicators || isInNavContext;
  }

  isListTitle(element) {
    // Check if element appears to be a title in a list of videos/items
    const parent = element.parentElement;
    if (!parent) return false;
    
    const parentClasses = parent.className?.toLowerCase() || '';
    const grandParent = parent.parentElement;
    const grandParentClasses = grandParent?.className?.toLowerCase() || '';
    
    // YouTube and video platform specific patterns
    const listIndicators = [
      'video', 'item', 'card', 'tile', 'thumb', 'grid',
      'recommendation', 'suggested', 'related', 'compact'
    ];
    
    return listIndicators.some(indicator =>
      parentClasses.includes(indicator) || grandParentClasses.includes(indicator)
    );
  }

  getElementDepth(element) {
    let depth = 0;
    let parent = element.parentElement;
    while (parent && depth < 15) { // Limit depth calculation to prevent infinite loops
      depth++;
      parent = parent.parentElement;
    }
    return depth;
  }

  processWebElement(element) {
    if (!this.isWebModeEnabled) return;
    if (this.processedWebElements.has(element)) return;
    if (element.querySelector('.subspace-word')) return;

    const text = element.textContent?.trim();
    if (!text || text.length < 5) return;

    // Process the element if it has text content
    this.highlightWordsInWebElement(element);
    this.processedWebElements.add(element);
  }

  highlightWordsInWebElement(element) {
    if (!element.textContent) return;

    const text = element.textContent;
    const words = this.extractWords(text);

    if (words.length === 0) return;

    // Create a document fragment to build the new content
    const fragment = document.createDocumentFragment();
    let lastIndex = 0;
    const currentLanguage = WordStorage.getCurrentLanguageSync();

    words.forEach(wordInfo => {
      // Add text before the word
      if (wordInfo.start > lastIndex) {
        const beforeText = text.substring(lastIndex, wordInfo.start);
        fragment.appendChild(document.createTextNode(beforeText));
      }

      // Create span for the word
      const wordSpan = document.createElement('span');
      wordSpan.textContent = wordInfo.word;
      wordSpan.classList.add('subspace-word', 'subspace-web-word');

      // Determine word status and add appropriate class using current language
      if (WordStorage.isWordKnownSync(wordInfo.word, currentLanguage)) {
        wordSpan.classList.add('known-word');
      } else if (WordStorage.isWordIgnoredSync(wordInfo.word, currentLanguage)) {
        wordSpan.classList.add('ignored-word');
      } else {
        wordSpan.classList.add('unknown-word');
      }

      fragment.appendChild(wordSpan);
      lastIndex = wordInfo.end;
    });

    // Add remaining text
    if (lastIndex < text.length) {
      const afterText = text.substring(lastIndex);
      fragment.appendChild(document.createTextNode(afterText));
    }

    // Replace element content
    element.innerHTML = '';
    element.appendChild(fragment);
  }

  processSubtitleElement(element) {
    // Skip if already processed
    if (element.querySelector('.subspace-word')) return;
    
    // Check if element has direct text content
    const hasDirectText = Array.from(element.childNodes).some(node => 
      node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 0
    );

    if (hasDirectText) {
      // Process the element itself if it has direct text
      this.highlightWordsInElement(element);
    } else {
      // Find all text-containing child elements
      const textElements = element.querySelectorAll('span, p, div');
      textElements.forEach(textElement => {
        if (!textElement.querySelector('.subspace-word')) {
          this.highlightWordsInElement(textElement);
        }
      });
    }
  }

  highlightWordsInElement(element) {
    if (!element.textContent) return;

    const text = element.textContent;
    const words = this.extractWords(text);

    if (words.length === 0) return;

    // Create a document fragment to build the new content
    const fragment = document.createDocumentFragment();
    let lastIndex = 0;
    const currentLanguage = WordStorage.getCurrentLanguageSync();

    words.forEach(wordInfo => {
      // Add text before the word
      if (wordInfo.start > lastIndex) {
        const beforeText = text.substring(lastIndex, wordInfo.start);
        fragment.appendChild(document.createTextNode(beforeText));
      }

      // Create span for the word
      const wordSpan = document.createElement('span');
      wordSpan.textContent = wordInfo.word;
      wordSpan.classList.add('subspace-word');

      // Determine word status and add appropriate class using current language
      if (WordStorage.isWordKnownSync(wordInfo.word, currentLanguage)) {
        wordSpan.classList.add('known-word');
      } else if (WordStorage.isWordIgnoredSync(wordInfo.word, currentLanguage)) {
        wordSpan.classList.add('ignored-word');
      } else {
        wordSpan.classList.add('unknown-word');
      }

      fragment.appendChild(wordSpan);
      lastIndex = wordInfo.end;
    });

    // Add remaining text
    if (lastIndex < text.length) {
      const afterText = text.substring(lastIndex);
      fragment.appendChild(document.createTextNode(afterText));
    }

    // Replace element content
    element.innerHTML = '';
    element.appendChild(fragment);
  }

  extractWords(text) {
    // Limit text length to prevent processing huge blocks
    if (text.length > 1000) {
      text = text.substring(0, 1000);
    }

    const wordRegex = /\b[a-zA-ZÀ-ÿ]+\b/g;
    const words = [];
    let match;
    let wordCount = 0;
    const maxWords = 100; // Limit words processed per element

    while ((match = wordRegex.exec(text)) !== null && wordCount < maxWords) {
      // Only process words between 2-20 characters
      if (match[0].length >= 2 && match[0].length <= 20) {
        words.push({
          word: match[0],
          start: match.index,
          end: match.index + match[0].length
        });
        wordCount++;
      }
    }

    return words;
  }

  setupContextMenu() {
    document.addEventListener('contextmenu', (e) => {
      const target = e.target;
      const isSubtitleWord = target.classList.contains('subspace-word') && !target.classList.contains('subspace-web-word');
      const isWebWord = target.classList.contains('subspace-web-word');
      
      if ((isSubtitleWord && this.isEnabled) || (isWebWord && this.isWebModeEnabled)) {
        if (target.classList.contains('unknown-word') || 
            target.classList.contains('known-word') ||
            target.classList.contains('ignored-word')) {
          e.preventDefault();
          this.showContextMenu(e, target);
        }
      } else {
        this.hideContextMenu();
      }
    });

    document.addEventListener('click', () => {
      this.hideContextMenu();
    });
  }

  setupShiftHoverFunctionality() {
    // Track currently hovered word element
    this.hoveredWordElement = null;
    
    // Listen for mouse hover to track current word under cursor
    document.addEventListener('mouseover', (e) => {
      const target = e.target;
      const isSubtitleWord = target.classList.contains('subspace-word') && !target.classList.contains('subspace-web-word');
      const isWebWord = target.classList.contains('subspace-web-word');
      
      // Check if we should track this word based on enabled modes
      const shouldTrack = (isSubtitleWord && this.isEnabled) || (isWebWord && this.isWebModeEnabled);
      
      if (shouldTrack && (target.classList.contains('unknown-word') || 
          target.classList.contains('known-word') ||
          target.classList.contains('ignored-word'))) {
        this.hoveredWordElement = target;
      } else {
        this.hoveredWordElement = null;
      }
    }, true);
    
    // Listen for mouse leave to clear tracked element
    document.addEventListener('mouseout', (e) => {
      const target = e.target;
      if (target === this.hoveredWordElement) {
        this.hoveredWordElement = null;
      }
    }, true);
    
    // Listen for Shift key press (keydown) - this is the "button click"
    document.addEventListener('keydown', async (e) => {
      // Only trigger on Shift key press
      if (e.key !== 'Shift') return;
      
      // Must have a word element under cursor
      if (!this.hoveredWordElement) return;

      // Check if the hovered word is from an enabled mode
      const target = this.hoveredWordElement;
      const isSubtitleWord = target.classList.contains('subspace-word') && !target.classList.contains('subspace-web-word');
      const isWebWord = target.classList.contains('subspace-web-word');
      
      if (!((isSubtitleWord && this.isEnabled) || (isWebWord && this.isWebModeEnabled))) return;
      
      // Prevent browser default behavior
      e.preventDefault();
      
      const word = target.textContent.trim();
      const currentLanguage = WordStorage.getCurrentLanguageSync();
      const isCurrentlyKnown = WordStorage.isWordKnownSync(word, currentLanguage);
      const isCurrentlyIgnored = WordStorage.isWordIgnoredSync(word, currentLanguage);
      
      // Process immediately
      if (isCurrentlyKnown) {
        // Known → Unknown
        await WordStorage.removeKnownWord(word, currentLanguage);
        await WordStorage.removeIgnoredWord(word, currentLanguage);
        
        // Immediate visual update
        target.classList.remove('known-word', 'ignored-word');
        target.classList.add('unknown-word');
        
        this.showShiftHoverFeedback(target, 'unknown');
        console.log(`Shift+Click: ${word} → Unknown`);
      } else if (isCurrentlyIgnored) {
        // Ignored → Unknown
        await WordStorage.removeKnownWord(word, currentLanguage);
        await WordStorage.removeIgnoredWord(word, currentLanguage);
        
        // Immediate visual update
        target.classList.remove('known-word', 'ignored-word');
        target.classList.add('unknown-word');
        
        this.showShiftHoverFeedback(target, 'unknown');
        console.log(`Shift+Click: ${word} → Unknown`);
      } else {
        // Unknown → Known
        await WordStorage.addKnownWord(word, currentLanguage);
        
        // Immediate visual update
        target.classList.remove('unknown-word', 'ignored-word');
        target.classList.add('known-word');
        
        this.showShiftHoverFeedback(target, 'known');
        console.log(`Shift+Click: ${word} → Known`);
      }
      
      // Notify popup of changes
      this.notifyPopupUpdate();
    });
  }

  showShiftHoverFeedback(wordElement, action) {
    // Prevent feedback on elements already being processed
    if (wordElement.dataset.processingFeedback === 'true') return;
    
    wordElement.dataset.processingFeedback = 'true';
    
    // Store original styles
    const originalBackground = wordElement.style.backgroundColor || '';
    const originalColor = wordElement.style.color || '';
    const originalTransition = wordElement.style.transition || '';
    
    // Apply immediate feedback without transition first
    wordElement.style.transition = 'none';
    
    if (action === 'known') {
      wordElement.style.backgroundColor = '#28a745';
      wordElement.style.color = 'white';
    } else if (action === 'unknown') {
      wordElement.style.backgroundColor = '#f8c80e';
      wordElement.style.color = 'black';
    }
    
    // Force reflow
    wordElement.offsetHeight;
    
    // Add smooth transition for fade out
    wordElement.style.transition = 'background-color 0.2s ease-out, color 0.2s ease-out';
    
    // Reset after showing feedback
    setTimeout(() => {
      wordElement.style.backgroundColor = originalBackground;
      wordElement.style.color = originalColor;
      
      setTimeout(() => {
        wordElement.style.transition = originalTransition;
        wordElement.dataset.processingFeedback = 'false';
      }, 200);
    }, 150);
  }

  showContextMenu(event, wordElement) {
    this.hideContextMenu();

    this.currentWord = wordElement.textContent.trim();
    const currentLanguage = WordStorage.getCurrentLanguageSync();
    const isKnown = WordStorage.isWordKnownSync(this.currentWord, currentLanguage);
    const isIgnored = WordStorage.isWordIgnoredSync(this.currentWord, currentLanguage);

    this.contextMenu = document.createElement('div');
    this.contextMenu.className = 'subspace-context-menu';
    
    // Show appropriate options based on current word status
    let menuHTML = '';
    
    if (isKnown) {
      menuHTML = `
        <div class="subspace-context-button" data-action="unknown">
          Unknown
        </div>
        <div class="subspace-context-button" data-action="ignored">
          Ignored
        </div>
      `;
    } else if (isIgnored) {
      menuHTML = `
        <div class="subspace-context-button" data-action="known">
          Known
        </div>
        <div class="subspace-context-button" data-action="unknown">
          Unknown
        </div>
      `;
    } else {
      menuHTML = `
        <div class="subspace-context-button" data-action="known">
          Known
        </div>
        <div class="subspace-context-button" data-action="ignored">
          Ignored
        </div>
      `;
    }
    
    this.contextMenu.innerHTML = menuHTML;

    this.contextMenu.style.left = event.pageX + 'px';
    this.contextMenu.style.top = event.pageY + 'px';

    document.body.appendChild(this.contextMenu);

    // Add click handlers
    this.contextMenu.addEventListener('click', async (e) => {
      const action = e.target.dataset.action;
      const currentLanguage = WordStorage.getCurrentLanguageSync();

      if (action === 'known') {
        await WordStorage.addKnownWord(this.currentWord, currentLanguage);
        console.log(`Added word "${this.currentWord}" to ${currentLanguage} known words`);
      } else if (action === 'unknown') {
        await WordStorage.removeKnownWord(this.currentWord, currentLanguage);
        await WordStorage.removeIgnoredWord(this.currentWord, currentLanguage);
        console.log(`Marked word "${this.currentWord}" as unknown in ${currentLanguage}`);
      } else if (action === 'ignored') {
        await WordStorage.addIgnoredWord(this.currentWord, currentLanguage);
        console.log(`Added word "${this.currentWord}" to ${currentLanguage} ignored words`);
      }

      this.hideContextMenu();
      
      // Re-scan both modes if enabled
      if (this.isEnabled) {
        this.removeAllHighlights('subtitle');
        this.scanExistingSubtitles();
      }
      if (this.isWebModeEnabled) {
        this.removeAllHighlights('web');
        this.scanExistingWebContent();
      }
      
      this.notifyPopupUpdate();
    });
  }

  hideContextMenu() {
    if (this.contextMenu) {
      this.contextMenu.remove();
      this.contextMenu = null;
      this.currentWord = null;
    }
  }

  notifyPopupUpdate() {
    // Send message to popup if it's open
    chrome.runtime.sendMessage({
      type: 'WORDS_UPDATED',
      language: WordStorage.getCurrentLanguageSync(),
      timestamp: Date.now()
    }).catch(() => {
      // Popup might not be open, that's fine
    });
  }

  removeAllHighlights(type = 'all') {
    let selector = '.subspace-word';
    
    if (type === 'subtitle') {
      selector = '.subspace-word:not(.subspace-web-word)';
    } else if (type === 'web') {
      selector = '.subspace-web-word';
    }
    
    // Remove from main document
    const highlightedWords = document.querySelectorAll(selector);
    highlightedWords.forEach(element => {
      const parent = element.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(element.textContent), element);
        parent.normalize();
      }
    });

    // Also remove from ASB Player shadow roots only
    const asbShadowRoots = this.getASBPlayerShadowRoots();
    asbShadowRoots.forEach(shadowRoot => {
      try {
        const shadowHighlights = shadowRoot.querySelectorAll(selector);
        shadowHighlights.forEach(element => {
          const parent = element.parentNode;
          if (parent) {
            parent.replaceChild(document.createTextNode(element.textContent), element);
            parent.normalize();
          }
        });
      } catch (e) {}
    });

    // Clear processed elements set if removing web highlights
    if (type === 'web' || type === 'all') {
      this.processedWebElements = new WeakSet();
    }
  }

  destroy() {
    if (this.observer) {
      this.observer.disconnect();
    }
    if (this.webObserver) {
      this.webObserver.disconnect();
    }
    // Disconnect all shadow observers
    for (const observer of this.shadowObservers) {
      observer.disconnect();
    }
    this.shadowObservers = [];
    this.observedShadowRoots = new WeakSet();
    
    if (this.periodicScanInterval) {
      clearInterval(this.periodicScanInterval);
    }
    if (this.webPeriodicScanInterval) {
      clearInterval(this.webPeriodicScanInterval);
    }
    this.hideContextMenu();
    this.removeAllHighlights();
  }
}

// Initialize the extension
let subSpaceMinker = null;

// Wait for DOM to be ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    subSpaceMinker = new SubSpaceMinker();
  });
} else {
  subSpaceMinker = new SubSpaceMinker();
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'EXTENSION_TOGGLED') {
    if (subSpaceMinker) {
      subSpaceMinker.isEnabled = message.enabled;
      if (message.enabled) {
        subSpaceMinker.setupMutationObserver();
        subSpaceMinker.scanExistingSubtitles();
      } else {
        subSpaceMinker.removeAllHighlights('subtitle');
        if (subSpaceMinker.observer) {
          subSpaceMinker.observer.disconnect();
        }
      }
    }
    sendResponse({success: true});
  } else if (message.type === 'WEB_MODE_TOGGLED') {
    if (subSpaceMinker) {
      subSpaceMinker.isWebModeEnabled = message.enabled;
      if (message.enabled) {
        subSpaceMinker.setupWebModeObserver();
        subSpaceMinker.scanExistingWebContent();
      } else {
        subSpaceMinker.removeAllHighlights('web');
        if (subSpaceMinker.webObserver) {
          subSpaceMinker.webObserver.disconnect();
        }
      }
    }
    sendResponse({success: true});
  } else if (message.type === 'LANGUAGE_CHANGED') {
    // Re-scan and re-highlight with new language immediately
    console.log('Language changed to:', message.language);
    if (subSpaceMinker) {
      subSpaceMinker.removeAllHighlights();
      if (subSpaceMinker.isEnabled) subSpaceMinker.scanExistingSubtitles();
      if (subSpaceMinker.isWebModeEnabled) subSpaceMinker.scanExistingWebContent();
    }
    sendResponse({success: true});
  }
});
