(function () {
  function initIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function initDropdowns() {
    const dropdowns = document.querySelectorAll('[data-dropdown]');

    function closeAll() {
      dropdowns.forEach((root) => {
        const menu = root.querySelector('[data-dropdown-menu]');
        if (menu) menu.classList.add('hidden');
      });
    }

    document.addEventListener('click', (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;

      const clickedDropdown = target.closest('[data-dropdown]');
      if (!clickedDropdown) {
        closeAll();
        return;
      }

      const trigger = target.closest('[data-dropdown-trigger]');
      if (!trigger) return;

      const menu = clickedDropdown.querySelector('[data-dropdown-menu]');
      if (!menu) return;

      // Toggle this one; close others
      dropdowns.forEach((root) => {
        const m = root.querySelector('[data-dropdown-menu]');
        if (!m) return;
        if (root === clickedDropdown) return;
        m.classList.add('hidden');
      });

      menu.classList.toggle('hidden');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAll();
    });
  }

  initIcons();
  initDropdowns();
})();
