import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Local development: run the API on :5000 (cd ../server && npm run dev) and leave VITE_API_URL empty.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:5000' } },
});
