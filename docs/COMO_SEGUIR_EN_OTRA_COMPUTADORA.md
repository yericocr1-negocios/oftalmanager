# Cómo seguir con OFTALMANAGER en otra computadora

Todo el proyecto vive en la nube. Si la computadora se malogra, no se pierde nada:

| Qué | Dónde está |
|---|---|
| Código (app, SQL, funciones, documentación) | GitHub: `yericocr1-negocios/oftalmanager` (rama `main`; se trabaja en `mejoras-dic`) |
| Base de datos, usuarios, archivos | Supabase (en la nube) |
| La app publicada para los clientes | Vercel (proyecto `oftalmanager`, se publica sola al actualizar `main`) |
| Claves secretas | **No** están en GitHub. Se sacan de nuevo de cada servicio (ver paso 4) |

## 1. Instalar programas en la laptop
1. **Node.js** versión 24 o superior (LTS): https://nodejs.org
2. **Git**: https://git-scm.com
3. **GitHub CLI**: https://cli.github.com → luego en una terminal: `gh auth login` (cuenta `yericocr1-negocios`).
4. (Opcional) **Claude Code** para seguir trabajando con el asistente.

## 2. Descargar el proyecto
```bash
gh repo clone yericocr1-negocios/oftalmanager
cd oftalmanager
git checkout mejoras-dic
npm install
```

## 3. Crear el archivo de claves
Copia `.env.example` con el nombre `.env.local` y llénalo.

## 4. De dónde sacar cada clave
- `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`: supabase.com → tu proyecto → Project Settings → API.
- `SUPABASE_ACCESS_TOKEN`: supabase.com → avatar → Account → Access Tokens → Generate new token.
- `GEMINI_API_KEY`: https://aistudio.google.com/apikey con la cuenta de Google correcta → Create API key.
  (También puedes copiarlas desde Vercel → proyecto → Settings → Environment Variables.)

## 5. Probar
```bash
npm run dev      # abre http://localhost:3000
npm run build    # comprueba que todo compila
```

## Reglas del proyecto
Ver `INSTRUCCIONES.md` (cómo trabajar por bloques, SQL numerados en `supabase/sql/`, etc.).
Los SQL del 01 al 23 ya están ejecutados en la base real.
