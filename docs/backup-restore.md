# Sauvegardes de la base HotelOps

Workflow : `.github/workflows/db-backup.yml` (GitHub Actions).

| Type      | Quand                   | Combien en garde-t-on ?                                        |
|-----------|-------------------------|----------------------------------------------------------------|
| Quotidien | tous les jours 02:17 UTC | 1 seul : le nouveau remplace l'ancien après vérification       |
| Mensuel   | le 1er à 03:37 UTC      | le précédent reste 7 jours après l'arrivée du nouveau, puis est supprimé |

Chaque sauvegarde est un `pg_dump` au format custom, vérifié (`pg_restore --list`),
puis **chiffré en AES-256** avant d'être stocké en artifact.

## Mise en place (une seule fois)

1. Dans Neon, récupérer l'URL de connexion **directe** (sans `-pooler`).
   Idéalement créer un rôle dédié en lecture seule :
   ```sql
   CREATE ROLE backup_ro LOGIN PASSWORD '...';
   GRANT pg_read_all_data TO backup_ro;
   ```
2. GitHub → *Settings → Secrets and variables → Actions* → créer :
   - `NEON_BACKUP_DATABASE_URL` = `postgresql://backup_ro:...@ep-xxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`
   - `BACKUP_PASSPHRASE` = une phrase longue (32+ caractères), **aussi notée hors de GitHub**.
3. Onglet *Actions* → « Sauvegarde base de données » → *Run workflow* pour tester.

## Restaurer

1. Télécharger l'artifact depuis l'onglet *Actions* (ou `gh run download`).
2. Déchiffrer :
   ```bash
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
     -in db-daily-AAAA-MM-JJ_HHMM.dump.enc -out restore.dump
   sha256sum restore.dump   # doit être identique à la valeur du fichier .sha256
   ```
3. Restaurer (de préférence d'abord sur une branche Neon de test) :
   ```bash
   pg_restore --clean --if-exists --no-owner --no-privileges \
     -d "postgresql://...neon.tech/neondb?sslmode=require" restore.dump
   ```

> Ne jamais committer un dump dans le dépôt (`*.dump`, `*.backup` sont ignorés par `.gitignore`).
