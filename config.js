// Supabase ulanishi. Supabase → Project Settings → API (yoki "Connect") bo'limidan oling.
// "anon public" kalit ochiq kalit — uni saytga qo'yish xavfsiz (huquqlar bazadagi RLS qoidalari bilan cheklangan).
// HECH QACHON "service_role" (secret) kalitini bu yerga qo'ymang!
window.APP_CONFIG = {
  supabaseUrl: "https://jrvyrcylayegzmskxtyb.supabase.co",
  supabaseKey: "sb_publishable_y2AYdPXiFWAuyEOY0I73nw_bAM8OW19",
};

// Configuration for IT Park Marg'ilon website
window.CONFIG = {
  // Social media links (add/remove or toggle visibility here)
  socialLinks: [
    { name: "Telegram", url: "https://t.me/itpark_uz", icon: "telegram", isVisible: true },
    { name: "Instagram", url: "https://instagram.com/itpark_uz", icon: "instagram", isVisible: true },
    { name: "YouTube", url: "https://www.youtube.com/channel/ITParkUz", icon: "youtube", isVisible: false },
    { name: "Facebook", url: "https://www.facebook.com/itparkuzbekistan", icon: "facebook", isVisible: false },
    { name: "Threads", url: "https://www.threads.net/@itpark_uz", icon: "threads", isVisible: false },
    { name: "LinkedIn", url: "https://www.linkedin.com/company/itpark-uzbekistan", icon: "linkedin", isVisible: false },
    { name: "X", url: "https://twitter.com/itpark_uz", icon: "x", isVisible: false }
  ],
  // Address block
  address: {
    text: "Manzil 📍 Marg'ilon sh. Guliston MFY B.Marg'iloniy tor 1a-uy 35-ATC 2-qavatida 📍 Marg'ilon Perinatal(roddom) markazi ro'parasidagi arkali ko'chada.",
    mapUrl: "https://www.google.com/maps?q=Marg'ilon%20IT%20Park"
  },
  // Phone numbers (up to two)
  phones: [
    "+998 90 650 34 83",
    "+998 99 367 64 14"
  ]
};

// Helper to render social icons in specified containers
function renderSocial(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const links = window.CONFIG.socialLinks.filter(l => l.isVisible);
  links.forEach(l => {
    const a = document.createElement('a');
    a.href = l.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.className = 'icon-btn';
    a.setAttribute('aria-label', l.name);
    a.innerHTML = `<i class="i-${l.icon.toLowerCase()}"></i>`;
    container.appendChild(a);
  });
}

// Populate address and map link
function populateAddress() {
  const addrElem = document.querySelector('[data-site="address"]');
  if (addrElem) {
    addrElem.textContent = window.CONFIG.address.text;
  }
  const mapLink = document.getElementById('mapLink');
  if (mapLink) {
    mapLink.href = window.CONFIG.address.mapUrl;
  }
}

// Populate phone numbers (supports up to two)
function populatePhones() {
  const phoneContainer = document.querySelector('[data-site="phone"]');
  if (!phoneContainer) return;
  phoneContainer.innerHTML = '';
  window.CONFIG.phones.forEach(num => {
    const a = document.createElement('a');
    a.href = `tel:${num.replace(/\s+/g, '')}`;
    a.textContent = num;
    a.style.marginRight = '8px';
    phoneContainer.appendChild(a);
  });
}

// Run after DOM ready
document.addEventListener('DOMContentLoaded', () => {
  renderSocial('socialHeader');
  renderSocial('socialFooter');
  populateAddress();
  populatePhones();
});
