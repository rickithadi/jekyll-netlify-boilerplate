// Builds a collapsible table of contents for long-form posts from their own headings
(function () {
  'use strict';

  var nav = document.getElementById('post-toc');
  var body = document.querySelector('.post-body');
  if (!nav || !body) {
    return;
  }

  var headings = Array.prototype.filter.call(
    body.querySelectorAll('h2, h3'),
    function (h) { return h.id; }
  );

  // Not worth a TOC for a short post
  if (headings.length < 4) {
    return;
  }

  var list = document.createElement('ol');
  list.className = 'post-toc-list';

  headings.forEach(function (heading) {
    var item = document.createElement('li');
    item.className = 'post-toc-item post-toc-item--' + heading.tagName.toLowerCase();

    var link = document.createElement('a');
    link.href = '#' + heading.id;
    link.textContent = heading.textContent;

    item.appendChild(link);
    list.appendChild(item);
  });

  var details = document.createElement('details');
  details.className = 'post-toc-details';

  var summary = document.createElement('summary');
  summary.textContent = 'Contents (' + headings.length + ')';
  details.appendChild(summary);
  details.appendChild(list);

  nav.appendChild(details);
  nav.hidden = false;
})();
