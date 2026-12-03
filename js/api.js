/* Capa de datos: lo único que habla con Supabase. El resto de la app usa F10Api. */
(function () {
  const MENSAJES = {
    "23P01": "Esa cancha ya tiene una reserva en ese horario.",
    "23505": "Ya existe un registro igual.",
    "23503": "No se puede eliminar porque tiene historial asociado.",
    "23514": "Hay un dato no válido. Revisa los valores.",
    "23502": "Falta un dato obligatorio.",
    "42501": "No tienes permiso para hacer esto.",
    "PGRST116": "El registro no existe o no tienes permiso.",
  };
  function traducir(e) {
    const err = new Error(MENSAJES[e.code] || e.message || "Error de conexión con la base de datos.");
    err.codigo = e.code;
    if (/Failed to fetch|NetworkError|Load failed/i.test(e.message || "")) {
      err.message = "Sin conexión: no se guardó. Revisa la señal e inténtalo de nuevo.";
    }
    return err;
  }
  window.F10TraducirError = traducir;

  // Las pruebas automáticas inyectan su propia implementación (misma interfaz).
  if (window.__F10_API_PRUEBA__) { window.F10Api = window.__F10_API_PRUEBA__; return; }

  const sb = window.supabase.createClient(window.F10_CONFIG.url, window.F10_CONFIG.key, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  async function run(q) {
    let res;
    try { res = await q; } catch (e) { throw traducir(e); }
    if (res.error) throw traducir(res.error);
    return res.data;
  }
  function filtrar(q, o) {
    for (const [k, v] of Object.entries(o.eq || {})) q = q.eq(k, v);
    for (const [k, v] of Object.entries(o.gte || {})) q = q.gte(k, v);
    for (const [k, v] of Object.entries(o.lte || {})) q = q.lte(k, v);
    for (const [k, v] of Object.entries(o.en || {})) q = q.in(k, v);
    return q;
  }

  window.F10Api = {
    /* opciones: { eq, gte, lte, en, orden: [[columna, ascendente]], limite } */
    select(tabla, o = {}) {
      let q = filtrar(sb.from(tabla).select("*"), o);
      for (const [col, asc] of o.orden || []) q = q.order(col, { ascending: asc !== false });
      if (o.limite) q = q.limit(o.limite);
      return run(q);
    },
    insert(tabla, fila) { return run(sb.from(tabla).insert(fila).select().single()); },
    update(tabla, eq, cambios) { return run(filtrar(sb.from(tabla).update(cambios), { eq }).select()); },
    remove(tabla, eq) { return run(filtrar(sb.from(tabla).delete(), { eq }).select()); },
    rpc(fn, args) { return run(sb.rpc(fn, args || {})); },
    auth: {
      async entrar(email, clave) {
        const { error } = await sb.auth.signInWithPassword({ email, password: clave });
        if (error) throw traducir(error);
      },
      // Crea la cuenta o cambia la contraseña con el código que dio el administrador
      // (función de borde f10-cuentas; no depende del correo electrónico).
      async activar(email, codigo, clave) {
        let res;
        try {
          res = await fetch(`${window.F10_CONFIG.url}/functions/v1/f10-cuentas`, {
            method: "POST",
            headers: { "content-type": "application/json", apikey: window.F10_CONFIG.key },
            body: JSON.stringify({ email, codigo, clave }),
          });
        } catch (e) { throw traducir(e); }
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.error) throw new Error(j.error || "No se pudo completar. Intenta de nuevo.");
      },
      salir() { return sb.auth.signOut(); },
      // Supabase puede bloquearse si se le llama dentro de este callback: por eso el setTimeout.
      alCambiar(cb) {
        sb.auth.onAuthStateChange((_evento, s) => {
          setTimeout(() => cb(s ? { id: s.user.id, email: s.user.email } : null), 0);
        });
      },
    },
  };
})();
