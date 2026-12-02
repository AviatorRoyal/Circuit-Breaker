import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
// explicit config path so the build works from any working directory
export default { plugins: { tailwindcss: { config: path.join(dir, 'tailwind.config.js') }, autoprefixer: {} } };
