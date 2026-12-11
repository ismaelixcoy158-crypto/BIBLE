(function () {
  var validThemes = [
    'warm-cream', 'sage', 'lavender', 'peach',
    'sky', 'rose', 'dark-elegant', 'dark-blue'
  ];
  try {
    var cached = localStorage.getItem('bible_app_theme_cache');
    var theme = validThemes.indexOf(cached) !== -1 ? cached : 'warm-cream';
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'warm-cream');
  }
})();

