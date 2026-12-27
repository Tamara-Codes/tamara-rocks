// Opens the book: with the mouse on wide screens, by tapping it on touch screens, or with the button.
(function () {
    var display = document.querySelector('.book-display');
    if (!display) return;
    var book = display.querySelector('.hardcover');
    var button = display.querySelector('.book-toggle');
    var backdrop = document.createElement('span');
    var wide = window.matchMedia('(min-width: 701px)');
    var still = window.matchMedia('(prefers-reduced-motion: reduce)');
    var flatten;

    backdrop.className = 'book-backdrop';
    display.append(backdrop);

    function set(open) {
        if (open === display.classList.contains('is-open')) return;
        clearTimeout(flatten);
        if (open) {
            // How far the spine has to travel to sit in the middle of the window.
            var spine = book.getBoundingClientRect().left + parseFloat(getComputedStyle(book).paddingLeft);
            display.style.setProperty('--shift', Math.round(document.documentElement.clientWidth / 2 - spine) + 'px');
            flatten = setTimeout(function () { display.classList.add('is-flat'); }, still.matches ? 0 : 1050);
        } else if (display.classList.contains('is-flat')) {
            // Back to the 3D book without any movement, so that closing starts from the open cover.
            display.classList.add('no-motion');
            display.classList.remove('is-flat');
            void display.offsetWidth;
            display.classList.remove('no-motion');
            void display.offsetWidth;
        }
        display.classList.toggle('is-open', open);
        document.body.classList.toggle('book-open', open);
        button.setAttribute('aria-expanded', open);
        button.textContent = open ? 'Close the book' : 'Open the book';
    }
    function toggle() { set(!display.classList.contains('is-open')); }

    button.addEventListener('click', toggle);
    book.addEventListener('pointerenter', function (event) {
        if (event.pointerType === 'mouse' && wide.matches) set(true);
    });
    book.addEventListener('pointerleave', function (event) {
        if (event.pointerType === 'mouse' && wide.matches) set(false);
    });
    book.addEventListener('click', function () {
        if (window.matchMedia('(hover: none)').matches) toggle();
    });
    // A click anywhere else closes it, as does Escape.
    document.addEventListener('click', function (event) {
        if (!book.contains(event.target) && event.target !== button) set(false);
    });
    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') set(false);
    });
    wide.addEventListener('change', function () { set(false); });
})();
