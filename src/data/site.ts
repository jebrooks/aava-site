export const site = {
  name: 'All ABoard VA',
  title: 'All ABoard VA - Wine Tours & Charcuterie',
  description:
    'Curated Virginia wine tours and handcrafted charcuterie boards for everyday gatherings and extraordinary celebrations.',
  email: 'info.allaboardva@gmail.com',
  customBoardEmail: 'allaboardva.tours.charcuterie@gmail.com',
  shopifyDraftOrderUrl: 'https://admin.shopify.com/store/allaboardva/draft_orders/new',
  phoneDisplay: '714-715-9836',
  phoneHref: 'tel:+17147159836',
  address: '5877 Washington Boulevard #50001, Arlington, VA 22205',
  nav: [
    { href: '/experiences', label: 'Experiences' },
    {
      href: '/charcuterie', label: 'Charcuterie',
      links: [
        { href: '/charcuterie-menu', label: 'Shop the menu' },
        { href: '/grazing-boards', label: 'Event Catering' },
      ],
    },
    { href: '/gift-certificates', label: 'Gift\u00a0Cards' },
    { href: '/about', label: 'About' },
    { href: '/contact', label: 'Contact' },
  ],
  social: [
    { href: 'https://instagram.com/allaboardva', label: 'Instagram' },
    { href: 'https://www.facebook.com/profile.php?id=61578145785278', label: 'Facebook' },
  ],
} as const;
