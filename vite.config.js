import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Preenche o public/sw.js copiado para o build com a lista de arquivos gerados
// (JS, CSS, fontes dos ícones), para o service worker guardá-los já na
// instalação. O BUILD vem do hash dessa lista: muda a cada deploy com código
// novo, o que faz o navegador instalar o service worker novo e limpar o cache
// antigo.
function precacheDoBuild() {
  let pastaSaida;
  let arquivos = [];

  return {
    name: "precache-do-build",
    apply: "build",
    configResolved(config) {
      pastaSaida = resolve(config.root, config.build.outDir);
    },
    generateBundle(_opcoes, bundle) {
      arquivos = Object.keys(bundle)
        .filter((nome) => !nome.endsWith(".map"))
        .sort();
    },
    closeBundle() {
      const caminhoSw = resolve(pastaSaida, "sw.js");
      const original = readFileSync(caminhoSw, "utf8");
      const build = createHash("sha256")
        .update(arquivos.join("\n"))
        .update(original)
        .digest("hex")
        .slice(0, 10);

      const trocar = (texto, de, para) => {
        if (!texto.includes(de)) {
          throw new Error(`precache-do-build: "${de}" não encontrado no sw.js`);
        }
        return texto.replace(de, para);
      };

      let sw = trocar(
        original,
        'const BUILD = "dev";',
        `const BUILD = "${build}";`
      );
      sw = trocar(
        sw,
        "const ARQUIVOS_DO_BUILD = [];",
        `const ARQUIVOS_DO_BUILD = ${JSON.stringify(arquivos.map((nome) => `./${nome}`))};`
      );
      writeFileSync(caminhoSw, sw);
    },
  };
}

export default defineConfig({
  plugins: [react(), precacheDoBuild()],
  // Caminhos relativos: funciona tanto na raiz (Vercel) quanto em subpasta.
  base: "./",
  // Mantém a pasta "build" do CRA para não quebrar o deploy existente.
  build: { outDir: "build" },
  server: { port: 5173 },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/setupTests.js",
  },
});
