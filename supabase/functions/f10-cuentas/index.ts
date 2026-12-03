// Club F-10 · crear o recuperar la contraseña con un código de acceso.
// La persona envía su correo, el código de 6 números que le dio el administrador
// y la contraseña que eligió. Si el código es válido (vigente, sin usar, menos de
// 5 intentos), se crea la cuenta o se le cambia la contraseña, ya confirmada,
// sin enviar ningún correo. Se publica con verify_jwt desactivado porque quien
// la llama todavía no tiene sesión; la protección es el propio código.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (status: number, cuerpo: Record<string, unknown>) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responder(405, { error: "Método no permitido." });

  let datos: { email?: unknown; codigo?: unknown; clave?: unknown };
  try { datos = await req.json(); } catch { return responder(400, { error: "Solicitud inválida." }); }
  const correo = String(datos.email ?? "").trim().toLowerCase();
  const codigo = String(datos.codigo ?? "").replace(/\s/g, "");
  const clave = String(datos.clave ?? "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) return responder(400, { error: "Escribe un correo válido." });
  if (!/^\d{6}$/.test(codigo)) return responder(400, { error: "El código tiene 6 números." });
  if (clave.length < 8) return responder(400, { error: "La contraseña debe tener al menos 8 caracteres." });
  if (clave.length > 72) return responder(400, { error: "La contraseña es demasiado larga." });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const { data: valido, error: e1 } = await admin.rpc("f10_consumir_codigo", { p_email: correo, p_codigo: codigo });
    if (e1) throw e1;
    if (!valido) return responder(400, { error: "Código incorrecto o vencido. Pide uno nuevo al administrador." });

    const { data: id, error: e2 } = await admin.rpc("f10_buscar_cuenta", { p_email: correo });
    if (e2) throw e2;
    const { error: e3 } = id
      ? await admin.auth.admin.updateUserById(id as string, { password: clave, email_confirm: true })
      : await admin.auth.admin.createUser({ email: correo, password: clave, email_confirm: true });
    if (e3) {
      const debil = /password/i.test(e3.message);
      console.error("auth:", e3.message);
      return responder(400, { error: debil ? "Esa contraseña no es aceptada: usa una más larga o menos común y pide un código nuevo." : "No se pudo crear la cuenta. Pide un código nuevo al administrador." });
    }
    const { error: e4 } = await admin.rpc("f10_vincular_cuenta", { p_email: correo });
    if (e4) throw e4;
    return responder(200, { ok: true });
  } catch (e) {
    console.error(e);
    return responder(500, { error: "No se pudo completar. Intenta de nuevo en un momento." });
  }
});
