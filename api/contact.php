<script>
  // Dynamic year
  document.getElementById('year').textContent = new Date().getFullYear();

  async function handleSubmit(event){
    event.preventDefault();

    const form = event.target;
    const status = document.getElementById('formStatus');

    status.style.display = 'block';
    status.textContent = 'Sending...';

    try{
      const res = await fetch('/api/contact.php', {
        method: 'POST',
        body: new FormData(form)
      });

      const data = await res.json().catch(() => ({}));

      if(!res.ok || !data.ok){
        throw new Error(data.error || 'Request failed');
      }

      status.textContent = '✅ Thank you. Your request has been received.';
      form.reset();
    }catch(err){
      console.error(err);
      status.textContent = '❌ Error sending request. Please try again or email ceo@lmcapital.ca';
    }
  }

  // Attach submit listener
  document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('contactForm');
    if (form) form.addEventListener('submit', handleSubmit);
  });

  // Smooth scroll to contact
  function scrollToContact() {
    const el = document.getElementById('contact');
    if(el) el.scrollIntoView({ behavior: 'smooth' });
  }

  // Mobile menu toggler
  (function(){
    const btn = document.getElementById('mobileMenuBtn');
    const nav = document.getElementById('mainNav');
    if(!btn || !nav) return;

    function openNav(){
      nav.style.display = 'flex';
      nav.style.flexDirection = 'column';
      nav.style.position = 'absolute';
      nav.style.top = '72px';
      nav.style.left = '0';
      nav.style.right = '0';
      nav.style.background = 'rgba(0,0,0,0.98)';
      nav.style.padding = '18px 20px';
      nav.style.gap = '14px';
      nav.style.borderBottom = '1px solid rgba(212,175,55,0.35)';
    }
    function closeNav(){
      nav.style.display = '';
      nav.style.flexDirection = '';
      nav.style.position = '';
      nav.style.top = '';
      nav.style.left = '';
      nav.style.right = '';
      nav.style.background = '';
      nav.style.padding = '';
      nav.style.gap = '';
      nav.style.borderBottom = '';
    }

    btn.addEventListener('click', () => {
      const isHidden = window.getComputedStyle(nav).display === 'none';
      if(isHidden) openNav();
      else closeNav();
    });

    nav.querySelectorAll('a').forEach(a => {
      a.addEventListener('click', () => {
        if (window.innerWidth <= 820) closeNav();
      });
    });

    window.addEventListener('resize', () => {
      if(window.innerWidth > 820) closeNav();
    });
  })();
</script>
