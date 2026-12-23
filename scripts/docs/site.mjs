/**
 * The pages of the help, in the order of the menu. The name is the file:
 * `scripts/docs/pages/{es,en}/<name>.md` becomes `docs/{es,en}/<name>.html`.
 */
export const LANGS = ['es', 'en'];

export const SECTIONS = {
  employees: [
    ['install', 'mail-check'],
    ['details', 'smartphone'],
    ['create', 'sparkles'],
    ['editor', 'panels-top-left'],
    ['problems', 'life-buoy'],
  ],
  admins: [
    ['start', 'rocket'],
    ['design', 'palette'],
    ['people', 'users'],
    ['assign', 'send'],
    ['gmail', 'mail'],
    ['outlook', 'mails'],
    ['invite', 'link'],
    ['banners', 'megaphone'],
    ['changes', 'refresh-cw'],
    ['joining', 'user-plus'],
    ['leaving', 'user-minus'],
    ['status', 'activity'],
    ['recover', 'history'],
    ['storage', 'hard-drive'],
    ['faq', 'circle-help'],
  ],
};

export const TEXT = {
  es: {
    name: 'Ayuda',
    other: { lang: 'en', label: 'English' },
    skip: 'Ir al contenido',
    menu: 'Menú',
    close: 'Cerrar el menú',
    pages: 'Páginas de la ayuda',
    home: 'Inicio de la ayuda',
    employees: 'Mi firma',
    admins: 'Las firmas de la empresa',
    toc: 'En esta página',
    zoom: 'Toca la imagen para verla más grande',
    pager: 'Página anterior y siguiente',
    previous: 'Anterior',
    next: 'Siguiente',
    note: 'Ten en cuenta:',
    warning: 'Atención:',
    result: 'Listo:',
    footer: 'Esta ayuda viene dentro del plugin: no carga nada de fuera ni envía datos a nadie.',
  },
  en: {
    name: 'Help',
    other: { lang: 'es', label: 'Español' },
    skip: 'Skip to content',
    menu: 'Menu',
    close: 'Close the menu',
    pages: 'Help pages',
    home: 'Help home',
    employees: 'My signature',
    admins: 'Company signatures',
    toc: 'On this page',
    zoom: 'Tap the image to see it larger',
    pager: 'Previous and next page',
    previous: 'Previous',
    next: 'Next',
    note: 'Good to know:',
    warning: 'Careful:',
    result: 'Done:',
    footer: 'This help comes inside the plugin: it loads nothing from outside and sends no data to anyone.',
  },
};
