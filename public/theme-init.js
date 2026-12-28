(function () {
  try {
    var darkDefaults = {
      'midnight-slate': ['#090e1a', '#e2e8f0', '#1e293b'],
      'cyberpunk-neon': ['#070312', '#f5d0fe', '#1b1035'],
      'emerald-forest': ['#04140e', '#d1fae5', '#123528'],
      'synthwave-sunset': ['#130826', '#fae8ff', '#2a134d'],
      'volcanic-obsidian': ['#0c0a09', '#f5f5f4', '#292524'],
      'dracula-velvet': ['#181622', '#f8f8f2', '#282a36'],
      'royal-amethyst': ['#10091f', '#ede9fe', '#251745'],
      'coffee-espresso': ['#120d0a', '#f5ebe0', '#2c2018'],
      'arctic-aurora': ['#03111a', '#e0f2fe', '#0f293a'],
      'retro-terminal': ['#030a04', '#bbf7d0', '#0c1f10'],
    };
    var lightDefaults = {
      'classic-light': ['#faf8ef', '#332c26', '#bbada0'],
      'sakura-blossom': ['#fff5f7', '#4a1d2d', '#dfbac6'],
      'ocean-breeze': ['#f0f9ff', '#0c2d48', '#9dc4dc'],
      'matcha-zen': ['#f4f9f3', '#1c3525', '#a6bea8'],
      'lavender-dream': ['#f6f3ff', '#2e1b4d', '#c0b2e3'],
      'nordic-frost': ['#f4f7fb', '#1e293b', '#bccad8'],
      'peach-sorbet': ['#fff7ed', '#431407', '#ebb68d'],
      'desert-sand': ['#fdf6ec', '#3e2723', '#cbb299'],
    };

    var themeId = '';
    var rawSettings = localStorage.getItem('2048_settings');
    if (rawSettings) {
      var parsed = JSON.parse(rawSettings);
      if (parsed && typeof parsed.themeId === 'string') {
        themeId = parsed.themeId;
      }
      if (parsed && parsed.animationsEnabled === false) {
        document.documentElement.classList.add('reduce-motion');
      }
    }
    if (!themeId) {
      var legacy = localStorage.getItem('2048_theme');
      if (legacy === 'light') themeId = 'classic-light';
      else if (legacy === 'dark') themeId = 'midnight-slate';
      else if (legacy) themeId = legacy;
    }

    var prefersDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;

    if (!themeId) {
      themeId = prefersDark ? 'midnight-slate' : 'classic-light';
    }

    var root = document.documentElement;
    var palette = darkDefaults[themeId] || lightDefaults[themeId];
    var isDark = Boolean(darkDefaults[themeId]) || (!lightDefaults[themeId] && prefersDark);
    if (isDark) {
      root.classList.add('dark');
      palette = palette || darkDefaults['midnight-slate'];
    } else {
      root.classList.remove('dark');
      palette = palette || lightDefaults['classic-light'];
    }

    if (palette) {
      root.style.setProperty('--bg-page', palette[0]);
      root.style.setProperty('--text-primary', palette[1]);
      root.style.setProperty('--board-bg', palette[2]);
    }
  } catch {
    // Ignore storage / JSON failures before hydration
  }
})();
