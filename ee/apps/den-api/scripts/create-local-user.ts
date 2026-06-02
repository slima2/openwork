import "../src/load-env.js"
import { and, eq, sql } from "@openwork-ee/den-db/drizzle"
import {
  AdminAllowlistTable,
  AuthUserTable,
  MemberTable,
  OrganizationTable,
} from "@openwork-ee/den-db/schema"
import { createDenTypeId } from "@openwork-ee/utils/typeid"
import { auth } from "../src/auth.js"
import { db } from "../src/db.js"
import { env } from "../src/env.js"

const EMAIL = (process.env.USER_EMAIL ?? "admin1@local.test").trim().toLowerCase()
const PASSWORD = process.env.USER_PASSWORD ?? "admin1"
const NAME = process.env.USER_NAME ?? "Admin One"
const ORG_SLUG = process.env.ORG_SLUG?.trim() || "acme-robotics-demo"
const ORG_ROLE = (process.env.ORG_ROLE ?? "admin").trim()
const PLATFORM_ADMIN = process.env.PLATFORM_ADMIN !== "0"

type UserId = typeof AuthUserTable.$inferSelect.id
type OrganizationId = typeof OrganizationTable.$inferSelect.id

async function ensureUser(): Promise<UserId> {
  const existing = await db
    .select()
    .from(AuthUserTable)
    .where(eq(AuthUserTable.email, EMAIL))
    .limit(1)

  if (!existing[0]) {
    await (auth.api as unknown as {
      signUpEmail(input: { body: { email: string; name: string; password: string } }): Promise<unknown>
    }).signUpEmail({
      body: {
        email: EMAIL,
        name: NAME,
        password: PASSWORD,
      },
    })
  }

  const rows = await db
    .select()
    .from(AuthUserTable)
    .where(eq(AuthUserTable.email, EMAIL))
    .limit(1)
  const user = rows[0]
  if (!user) {
    throw new Error(`Failed to create user ${EMAIL}.`)
  }

  await db
    .update(AuthUserTable)
    .set({ emailVerified: true, name: NAME, updatedAt: new Date() })
    .where(eq(AuthUserTable.id, user.id))

  return user.id
}

async function ensurePlatformAdmin() {
  if (!PLATFORM_ADMIN) {
    return
  }

  await db
    .insert(AdminAllowlistTable)
    .values({
      id: createDenTypeId("adminAllowlist"),
      email: EMAIL,
      note: "Local dev user",
    })
    .onDuplicateKeyUpdate({
      set: {
        note: "Local dev user",
        updated_at: sql`CURRENT_TIMESTAMP(3)`,
      },
    })
}

async function ensureOrgMember(userId: UserId) {
  const org = await db
    .select()
    .from(OrganizationTable)
    .where(eq(OrganizationTable.slug, ORG_SLUG))
    .limit(1)

  if (!org[0]) {
    console.warn(`Organization slug "${ORG_SLUG}" not found; skipped org membership.`)
    return
  }

  await ensureMember(org[0].id, userId, ORG_ROLE)
}

async function ensureMember(organizationId: OrganizationId, userId: UserId, role: string) {
  const existing = await db
    .select()
    .from(MemberTable)
    .where(and(eq(MemberTable.organizationId, organizationId), eq(MemberTable.userId, userId)))
    .limit(1)

  if (existing[0]) {
    await db.update(MemberTable).set({ role }).where(eq(MemberTable.id, existing[0].id))
    return
  }

  await db.insert(MemberTable).values({
    id: createDenTypeId("member"),
    organizationId,
    role,
    userId,
  })
}

async function main() {
  if (env.devMode !== true && process.env.OPENWORK_DEV_MODE !== "1") {
    throw new Error("Refusing to create local users outside OPENWORK_DEV_MODE=1.")
  }

  const userId = await ensureUser()
  await ensurePlatformAdmin()
  await ensureOrgMember(userId)

  console.log(`Created/updated user ${EMAIL}`)
  console.log(`Password: ${PASSWORD}`)
  console.log(`Platform admin: ${PLATFORM_ADMIN ? "yes" : "no"}`)
  console.log(`Org: ${ORG_SLUG} (${ORG_ROLE})`)
  console.log(`Sign in: http://localhost:3005/?mode=sign-in`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
