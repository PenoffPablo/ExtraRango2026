import '@testing-library/jest-dom';
import { vi } from 'vitest';

// `after()` de Next exige un contexto de request real. En los tests de route handlers se ejecuta
// la tarea en el momento (los emails van a la consola de desarrollo o a un mock de enviarCorreo).
vi.mock('next/server', async (original) => ({
    ...(await original<typeof import('next/server')>()),
    after: (tarea: () => unknown) => { void Promise.resolve().then(tarea).catch(() => {}); },
}));

// Sin SMTP configurado, enviarCorreo imprime el email en desarrollo: en los tests no ensuciar la salida.
vi.spyOn(console, 'info').mockImplementation(() => {});
