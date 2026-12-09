/* ==========================================================================
   Tangelo — Comportamiento del sitio (sin dependencias)
   ========================================================================== */

/* La URL pública de Azure Functions se configura en
   assets/config/tangelo-leads.json. No agregar claves ni secretos aquí. */
const TANGELO_LEADS_CONFIG = "assets/config/tangelo-leads.json";

async function cargarEndpointLeads() {
  const respuesta = await fetch(TANGELO_LEADS_CONFIG, { cache: "no-store" });
  if (!respuesta.ok) throw new Error("No se pudo cargar la configuración del formulario");
  const config = await respuesta.json();
  const endpoint = String(config.endpoint || "").trim();
  if (!endpoint || endpoint.includes("PEGA_AQUI") || endpoint.includes("REEMPLAZAR")) {
    throw new Error("Formulario todavía no configurado");
  }
  const url = new URL(endpoint);
  // Solo HTTPS: nunca transmitir datos del visitante por HTTP.
  if (url.protocol !== "https:" || url.username || url.password || url.search || !/\/api\/leads\/?$/.test(url.pathname)) {
    throw new Error("La URL de la función debe ser HTTPS y terminar en /api/leads, sin claves ni parámetros");
  }
  return url.toString();
}

// El honeypot es invisible para usuarios normales y bloquea algunos bots.
function agregarCampoAntispam(form) {
  if (form.querySelector('[name="website"]')) return;
  const contenedor = document.createElement("div");
  contenedor.setAttribute("aria-hidden", "true");
  contenedor.style.cssText = "position:absolute;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden;";
  const etiqueta = document.createElement("label");
  etiqueta.textContent = "Página web (dejar vacío) ";
  const campo = document.createElement("input");
  campo.name = "website";
  campo.type = "text";
  campo.autocomplete = "off";
  campo.tabIndex = -1;
  etiqueta.appendChild(campo);
  contenedor.appendChild(etiqueta);
  form.appendChild(contenedor);
}

document.addEventListener("DOMContentLoaded", () => {
  /* Menú móvil */
  const toggle = document.querySelector(".menu-toggle");
  const nav = document.getElementById("nav-principal");
  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const abierto = nav.classList.toggle("abierto");
      toggle.setAttribute("aria-expanded", abierto);
    });
  }

  /* Año en el pie */
  document.querySelectorAll("[data-anio]").forEach(el => (el.textContent = new Date().getFullYear()));

  /* Aviso de cookies */
  const aviso = document.querySelector(".cookies");
  const leer = () => { try { return localStorage.getItem("tg-cookies"); } catch (e) { return null; } };
  const guardar = v => { try { localStorage.setItem("tg-cookies", v); } catch (e) {} };
  if (aviso && !leer()) aviso.classList.add("visible");
  document.querySelectorAll("[data-cookies]").forEach(btn =>
    btn.addEventListener("click", () => {
      guardar(btn.dataset.cookies);
      aviso.classList.remove("visible");
      // Analytics y píxeles de terceros solo con aceptación.
    })
  );

  /* Cotizaciones y Aliados — el mismo endpoint, asunto según el tipo */
  document.querySelectorAll('form[data-form]').forEach(form => {
    agregarCampoAntispam(form);
    const estado = form.querySelector(".form__estado");
    const boton = form.querySelector('button[type="submit"]');
    if (!estado || !boton) return;
    let enviando = false;
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (enviando) return;
      estado.className = "form__estado";
      estado.textContent = "";
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }
      const datos = Object.fromEntries(new FormData(form).entries());
      datos.origen = form.dataset.form;
      datos.pagina = location.origin + location.pathname;
      enviando = true;
      boton.disabled = true;
      const textoOriginal = boton.textContent;
      boton.textContent = "Enviando solicitud…";
      try {
        const endpoint = await cargarEndpointLeads();
        const respuesta = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(datos)
        });
        let resultado = {};
        try { resultado = await respuesta.json(); } catch (_) {}
        if (!respuesta.ok || resultado.ok !== true) {
          if (respuesta.status === 429) throw new Error("Por seguridad, alcanzaste el límite de envíos. Intenta más tarde.");
          if (respuesta.status === 422) throw new Error(resultado.mensaje || "Revisa los datos del formulario.");
          if (respuesta.status === 403) throw new Error("No fue posible verificar la solicitud. Recarga la página y vuelve a intentar.");
          throw new Error("No pudimos enviar la solicitud en este momento.");
        }
        form.reset();
        estado.textContent = (form.dataset.exito || "¡Gracias! Tu solicitud fue enviada correctamente. Un asesor de Tangelo te contactará pronto.") +
          (resultado.referencia ? ` Referencia: ${resultado.referencia}.` : "");
        estado.classList.add("ok");
      } catch (error) {
        const mensajesSeguros = [
          "Por seguridad, alcanzaste el límite de envíos. Intenta más tarde.",
          "Revisa los datos del formulario.",
          "No fue posible verificar la solicitud. Recarga la página y vuelve a intentar."
        ];
        const esValidacion = error && /^Falta el campo |^El campo |^Correo electrónico inválido$|^Equipo no válido$|^Debe aceptar el aviso de privacidad$/.test(error.message);
        estado.textContent = mensajesSeguros.includes(error?.message) || esValidacion
          ? error.message
          : "No pudimos enviar tu información. Intenta de nuevo o contáctanos por WhatsApp al +52 55 4422 9861.";
        estado.classList.add("error");
      } finally {
        boton.disabled = false;
        boton.textContent = textoOriginal;
        enviando = false;
      }
    });
  });
});
