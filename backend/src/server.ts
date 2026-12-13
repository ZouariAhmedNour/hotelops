import type { Server } from "http";
import app from "./app";
import { port } from "./config/env";
import { prisma } from "./config/prisma";

let server: Server | undefined;
let shuttingDown = false;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Neon peut mettre quelques secondes à se réveiller : on réessaie avant d'abandonner. */
async function connectWithRetry(attempts = 5) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await prisma.$connect();
      return;
    } catch (error) {
      console.error(`[démarrage] Base injoignable (essai ${attempt}/${attempts}) :`, (error as Error).message);
      if (attempt === attempts) throw error;
      await wait(attempt * 2000); // 2 s, 4 s, 6 s, 8 s
    }
  }
}

/**
 * Arrêt propre : on n'accepte plus de nouvelles requêtes, on laisse finir celles
 * en cours, puis on ferme la base. Render envoie SIGTERM à chaque redéploiement.
 */
async function shutdown(reason: string, exitCode: number) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[arrêt] ${reason} : arrêt propre en cours…`);

  // Si quelque chose bloque, on force l'arrêt au bout de 10 s.
  const force = setTimeout(() => process.exit(exitCode), 10_000);
  force.unref();

  try {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    await prisma.$disconnect();
  } catch (error) {
    console.error("[arrêt] Erreur pendant l'arrêt :", error);
  } finally {
    process.exit(exitCode);
  }
}

process.on("SIGTERM", () => void shutdown("SIGTERM (redéploiement)", 0));
process.on("SIGINT", () => void shutdown("SIGINT (Ctrl+C)", 0));

/**
 * Erreur que personne n'a gérée : l'état du processus n'est plus fiable.
 * On l'écrit dans les logs puis on quitte proprement : Render (ou ts-node-dev
 * en local) relance aussitôt un serveur neuf, au lieu d'un serveur bloqué.
 */
process.on("unhandledRejection", (reason) => {
  console.error("[crash] Promesse rejetée non gérée :", reason);
  void shutdown("erreur non gérée", 1);
});
process.on("uncaughtException", (error) => {
  console.error("[crash] Exception non gérée :", error);
  void shutdown("exception non gérée", 1);
});

async function main() {
  try {
    await connectWithRetry();
  } catch (error) {
    console.error("Erreur de connexion à la BDD:", error);
    process.exit(1);
  }
  console.log("Base de données connectée");

  server = app.listen(port, "0.0.0.0", () => {
    console.log(`Serveur démarré sur le port ${port}`);
    console.log(`Swagger disponible sur http://localhost:${port}/api-docs`);
  });

  // Délais anti-blocage :
  // - une connexion qui n'envoie pas ses en-têtes complets est coupée (attaque « slowloris ») ;
  // - une requête dont le corps n'arrive pas en 2 min est abandonnée ;
  // - keepAliveTimeout < headersTimeout, comme le demande Node.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 120_000;
  server.maxHeadersCount = 100;
}

main();