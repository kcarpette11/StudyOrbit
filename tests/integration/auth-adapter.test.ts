import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// The Auth.js Prisma adapter's tables (migration 0002): an OAuth sign-up can
// create a nameless user with an account and a session, the adapter's unique
// keys reject duplicates, and deleting a user takes their accounts and
// sessions with it.

type PrismaClient = import("@project/db").PrismaClient;
let prisma: PrismaClient;

const DAY_MS = 24 * 60 * 60 * 1000;
const inThirtyDays = () => new Date(Date.now() + 30 * DAY_MS);

const githubAccount = (providerAccountId: string) => ({
  type: "oauth",
  provider: "github",
  providerAccountId,
  access_token: "gho_test",
  token_type: "bearer",
  scope: "read:user,user:email",
});

const UNIQUE_VIOLATION = { code: "P2002" };

beforeAll(async () => {
  process.env.PGLITE_DATA_DIR = "memory://";
  delete process.env.DATABASE_URL;
  const db = await import("@project/db");
  prisma = db.prisma;
}, 30000);

beforeEach(async () => {
  await prisma.session.deleteMany();
  await prisma.account.deleteMany();
  await prisma.verificationToken.deleteMany();
  await prisma.user.deleteMany();
});

describe("Auth.js adapter tables", () => {
  it("creates a user without a name, linked to an account and a session", async () => {
    const user = await prisma.user.create({
      data: {
        email: "octo@example.test",
        image: "https://avatars.example.test/octo.png",
        accounts: { create: githubAccount("gh-1001") },
        sessions: { create: { sessionToken: "token-1", expires: inThirtyDays() } },
      },
    });
    expect(user.name).toBeNull();
    expect(user.emailVerified).toBeNull();

    // The two lookups the adapter makes on every sign-in and every request.
    const account = await prisma.account.findUnique({
      where: { provider_providerAccountId: { provider: "github", providerAccountId: "gh-1001" } },
      include: { user: true },
    });
    expect(account?.user.id).toBe(user.id);

    const session = await prisma.session.findUnique({
      where: { sessionToken: "token-1" },
      include: { user: true },
    });
    expect(session?.user.email).toBe("octo@example.test");
  });

  it("rejects a second link to the same provider account, even from another user", async () => {
    await prisma.user.create({
      data: { email: "first@example.test", accounts: { create: githubAccount("gh-7") } },
    });
    const other = await prisma.user.create({ data: { email: "other@example.test" } });

    await expect(
      prisma.account.create({ data: { ...githubAccount("gh-7"), userId: other.id } }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);

    // Same provider, different provider account: allowed.
    await prisma.account.create({ data: { ...githubAccount("gh-8"), userId: other.id } });
    expect(await prisma.account.count()).toBe(2);
  });

  it("rejects a duplicate session token", async () => {
    const a = await prisma.user.create({ data: { email: "a@example.test" } });
    const b = await prisma.user.create({ data: { email: "b@example.test" } });
    await prisma.session.create({
      data: { sessionToken: "same-token", userId: a.id, expires: inThirtyDays() },
    });

    await expect(
      prisma.session.create({
        data: { sessionToken: "same-token", userId: b.id, expires: inThirtyDays() },
      }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
    expect(await prisma.session.count()).toBe(1);
  });

  it("rejects a duplicate verification token for the same identifier", async () => {
    const expires = inThirtyDays();
    await prisma.verificationToken.create({
      data: { identifier: "a@example.test", token: "t-1", expires },
    });

    await expect(
      prisma.verificationToken.create({
        data: { identifier: "a@example.test", token: "t-1", expires },
      }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);

    // The key is the pair: either half alone may repeat.
    await prisma.verificationToken.create({
      data: { identifier: "a@example.test", token: "t-2", expires },
    });
    await prisma.verificationToken.create({
      data: { identifier: "b@example.test", token: "t-1", expires },
    });
    expect(await prisma.verificationToken.count()).toBe(3);
  });

  it("deleting a user deletes their accounts and sessions, and nobody else's", async () => {
    // A dev-stub-style id: the adapter's tables key users by any string id.
    await prisma.user.create({
      data: {
        id: "demo-user",
        email: "demo@example.test",
        name: "Demo",
        accounts: { create: githubAccount("gh-demo") },
        sessions: {
          create: [
            { sessionToken: "demo-laptop", expires: inThirtyDays() },
            { sessionToken: "demo-phone", expires: inThirtyDays() },
          ],
        },
      },
    });
    await prisma.user.create({
      data: {
        email: "keep@example.test",
        accounts: { create: githubAccount("gh-keep") },
        sessions: { create: { sessionToken: "keep-token", expires: inThirtyDays() } },
      },
    });

    await prisma.user.delete({ where: { id: "demo-user" } });

    expect(await prisma.account.findMany({ select: { providerAccountId: true } })).toEqual([
      { providerAccountId: "gh-keep" },
    ]);
    expect(await prisma.session.findMany({ select: { sessionToken: true } })).toEqual([
      { sessionToken: "keep-token" },
    ]);
  });
});
