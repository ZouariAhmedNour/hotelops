import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { jwtExpiresIn, jwtSecret } from "../config/env";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/appError";

/** Role attribue a toute inscription publique (app mobile / page d'inscription). */
export const CLIENT_ROLE_CODE = "CLIENT";

const BCRYPT_ROUNDS = 12;

/**
 * Hash factice calcule une seule fois : quand l'email n'existe pas, on compare
 * quand meme le mot de passe a ce hash pour que le temps de reponse soit le meme
 * qu'avec un email existant (sinon on peut deviner quels emails ont un compte).
 */
const DUMMY_HASH = bcrypt.hashSync("hotelops-timing-equalizer", BCRYPT_ROUNDS);

// Selection sans passwordHash : le hash ne sort jamais du service.
const safeUserSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  roleId: true,
  isActive: true,
  createdAt: true,
  role: { select: { id: true, name: true, code: true, description: true } },
} as const;

async function getClientRoleId(): Promise<number> {
  // upsert : le role existe deja apres la migration, mais on reste robuste
  // sur une base qui n'aurait pas encore ete migree.
  const role = await prisma.role.upsert({
    where: { code: CLIENT_ROLE_CODE },
    update: {},
    create: {
      code: CLIENT_ROLE_CODE,
      name: "Client",
      description: "Client de l'hôtel inscrit depuis l'application",
    },
    select: { id: true },
  });
  return role.id;
}

// ================= REGISTER =================
export const register = async ({
  firstName,
  lastName,
  email,
  password,
  phone,
}: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  phone?: string;
}) => {
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });

  if (existing) {
    throw new AppError("Cet email est déjà utilisé", 409);
  }

  // Inscription publique => role CLIENT, jamais un role du personnel.
  // Les comptes staff sont crees par un ADMIN (module agents / utilisateurs).
  const roleId = await getClientRoleId();
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  return prisma.user.create({
    data: { firstName, lastName, email, passwordHash, phone, roleId },
    select: safeUserSelect,
  });
};

// ================= LOGIN =================
export const login = async ({ email, password }: { email: string; password: string }) => {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { ...safeUserSelect, passwordHash: true },
  });

  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  // Meme message dans tous les cas : pas d'indice sur l'existence du compte.
  if (!user || !valid || !user.isActive) {
    throw new AppError("Identifiants invalides", 401);
  }

  const token = jwt.sign(
    { userId: user.id, email: user.email, roleCode: user.role.code },
    jwtSecret,
    { expiresIn: jwtExpiresIn, algorithm: "HS256" },
  );

  const { passwordHash: _passwordHash, ...safeUser } = user;
  return { token, user: safeUser };
};

// ================= GET ME =================
export const getMe = async (userId: number) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: safeUserSelect,
  });

  if (!user) {
    throw new AppError("Utilisateur introuvable", 404);
  }

  return user;
};
