
document.addEventListener("DOMContentLoaded", function () {
  // Gestione dei collegamenti del menu
  const menuLinks = document.querySelectorAll("nav a");

  menuLinks.forEach(function (link) {
    link.addEventListener("click", function () {
      menuLinks.forEach(function (item) {
        item.classList.remove("active");
      });

      link.classList.add("active");
    });
  });

  // Scorrimento fluido alle sezioni
  document.querySelectorAll('a[href^="#"]').forEach(function (link) {
    link.addEventListener("click", function (event) {
      const target = document.querySelector(link.getAttribute("href"));

      if (target) {
        event.preventDefault();
        target.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      }
    });
  });

  // Aggiornamento automatico dell'anno nel footer
  const year = document.querySelector("[data-current-year]");

  if (year) {
    year.textContent = new Date().getFullYear();
  }

  console.log("Agenzia Sambati: sito caricato correttamente.");
});
