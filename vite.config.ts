import { existsSync, readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { letterAudio } from "./src/audio-server";
import { letterStorage } from "./src/storage-server";

// Use HTTPS when a local certificate is available (see README).
const certKey = ".cert/key.pem";
const certCrt = ".cert/cert.pem";
const https =
  existsSync(certKey) && existsSync(certCrt)
    ? { key: readFileSync(certKey), cert: readFileSync(certCrt) }
    : undefined;

export default defineConfig({
  plugins: [react(), letterStorage(), letterAudio()],
  server: { https },
});
