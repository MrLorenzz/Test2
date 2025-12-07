# SubSpace Minker V1 - Browser Extension

## Overview

SubSpace Minker V1 is a Chrome browser extension designed for language learners who consume content with subtitles. It helps users manage vocabulary by detecting, highlighting, and tracking unknown words within subtitles rendered by the ASB Player extension. The extension supports multiple languages (English and Italian) and works offline using local storage for word management.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

**Popup Interface (popup.html/popup.js/popup.css)**
- **Purpose**: Provides the main user interface for controlling the extension and managing word lists
- **Key Features**:
  - Dual-mode toggles: "Pop Corn Mode" (subtitle-only) and "Inmersion Web" (full-page)
  - Language selection between English and Italian
  - Tabbed interface displaying saved words per language
  - Individual word deletion and bulk "clear all" functionality
  - **Export/Import Backup**: Download and restore word lists as JSON files
- **Design Pattern**: Dark space-themed UI with color palette (`#030112` background, accent colors `#697499`, `#f8c80e`, `#d1f5f0`, `#ef7809`)
- **State Management**: PopupController class manages UI state, syncs with chrome.storage, and listens for real-time updates

**Content Script (content.js)**
- **Purpose**: Detects and manipulates subtitle text in the DOM
- **Key Responsibilities**:
  - Monitors ASB Player shadow DOM for subtitle elements
  - Highlights unknown words in red (`#b22222`) using CSS classes
  - Provides context menu for word management (Known/Ignored/Unknown actions)
  - Supports both subtitle-only mode and full web-page mode
- **Architecture Decision**: Uses MutationObserver pattern to detect dynamic subtitle changes without impacting performance
  - **Rationale**: Subtitles change frequently during video playback; polling would be inefficient
  - **Implementation**: Multiple observers for shadow DOM, web content, and nested shadow roots
- **Shadow DOM Handling**: Special logic to traverse and monitor ASB Player's shadow DOM elements
  - **Challenge**: ASB Player renders subtitles within shadow DOM, inaccessible via normal DOM queries
  - **Solution**: WeakSet tracking of observed shadow roots to avoid duplicate observers

### Data Storage Architecture

**Storage Abstraction (storage.js)**
- **Primary Storage**: Chrome Extension Storage API (`chrome.storage.local`)
- **Fallback Storage**: localStorage for synchronous access in content scripts
- **Data Structure**:
  ```
  - subspace_known_words_english: Array of known English words
  - subspace_known_words_italian: Array of known Italian words
  - subspace_ignored_words_english: Array of ignored English words
  - subspace_ignored_words_italian: Array of ignored Italian words
  - subspace_current_language: Active language selection
  - subspace_extension_enabled: Extension on/off state
  - subspace_web_mode_enabled: Web mode on/off state
  ```
- **Design Choice**: Language-specific storage keys
  - **Rationale**: Allows independent word lists per language without data conflicts
  - **Benefit**: Users can learn multiple languages simultaneously

**State Synchronization**
- Dual storage approach (chrome.storage + localStorage) ensures compatibility across extension contexts
- Real-time updates via `chrome.storage.onChanged` and `chrome.runtime.onMessage`
- Content script maintains local cache for performance

### Extension Architecture

**Manifest V3 Structure**
- **Service Worker** (background.js): Minimal message forwarding between content scripts and popup
- **Content Scripts**: Injected on all HTTP/HTTPS pages with storage.js and content.js
- **Permissions**:
  - `storage`: For word list persistence
  - `contextMenus`: For right-click word actions
  - `activeTab`: For accessing page content
  - `host_permissions`: All URLs for subtitle detection

**Communication Flow**
1. Content script detects word interactions → Updates chrome.storage
2. Storage change triggers event → Background script forwards message
3. Popup receives update → Refreshes UI to display current word lists

### Component Responsibilities

**SubSpaceMinker Class (content.js)**
- Manages multiple MutationObservers for different DOM contexts
- Tracks processed elements using WeakSet to avoid duplicate processing
- Handles keyboard state (Shift key detection) for enhanced interactions
- Differentiates between subtitle mode and web mode behavior

**PopupController Class (popup.js)**
- Manages tab switching between English and Italian word lists
- Handles toggle states for extension enable/disable and mode switching
- Renders word lists dynamically with delete functionality
- Exports word lists to JSON format

**WordStorage Class (storage.js)**
- Provides async/sync methods for cross-context compatibility
- Abstracts storage implementation details from other components
- Handles language-specific CRUD operations for words
- Manages extension configuration state

### CSS Architecture (popup.css)

**Design System**
- CSS custom properties for consistent theming
- Dark mode color scheme with space aesthetic
- Responsive layout for 400px popup width
- Component-based styling with clear naming conventions

## External Dependencies

### Browser APIs
- **Chrome Extension APIs**:
  - `chrome.storage.local`: Primary data persistence
  - `chrome.runtime`: Message passing between extension contexts
  - `chrome.action`: Popup trigger and icon management
  - `chrome.contextMenus`: Right-click word actions (implied, permission declared)
- **Web APIs**:
  - `localStorage`: Fallback storage for content script synchronous access
  - `MutationObserver`: DOM change detection for dynamic subtitles
  - `WeakSet`: Memory-efficient element tracking

### Third-Party Integration

**ASB Player Extension**
- **Integration Point**: Extension detects and monitors ASB Player's shadow DOM elements
- **Detection Strategy**: Searches for elements with class/id containing "asbplayer"
- **Shadow DOM Access**: Requires special traversal logic as ASB Player renders subtitles in isolated shadow roots
- **Platform Support**: Works with ASB Player on YouTube, Jellyfin, and other platforms

### Assets
- Banner images: `assets/banner-top.png`, `assets/banner-bottom.png`
- Mode icons: `assets/popcorn-icon.png`, `assets/web-icon.png`
- Extension icons: `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png`
- Flag icons (to be added): `flag-it` (Italy), `flag-en` (English) in color and grayscale variants

### No External Services
- **Offline-First**: All functionality works without internet connection
- **No API Calls**: No external HTTP requests or third-party services
- **Local Processing**: All word detection and management happens client-side