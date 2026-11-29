// Turns the preloaded Google Fonts stylesheet into a real one once the page has started painting.
(function () {
  var link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Public+Sans:wght@400;500;600;700&display=swap';
  document.head.appendChild(link);
})();
