import { currentUserId } from "@project/auth";
import { CreateUser, getMe, createMe } from "@project/domain";

export const dynamic = "force-dynamic";

const unauthenticated = () =>
  Response.json(
    { error: { code: "UNAUTHENTICATED", message: "Sign in first" } },
    { status: 401 }
  );

  const serverError = () =>
  Response.json(
    { error: { code: "SERVER_ERROR", message: "Something went wrong" } },
    { status: 500 }
  );

// GET /api/me  "show me my profile"
export async function GET() {
  const userId = await currentUserId();
  if (!userId) return unauthenticated();
try{
  const user = await getMe(userId);
  if (!user) {
    return Response.json(
      { error: { code: "NOT_FOUND", message: "Profile not found" } },
      { status: 404 }
    );
  }

  return Response.json({ user });
} catch {
  return serverError();
}

}

// POST /api/me  "create my profile"
export async function POST(req: Request) {
  const userId = await currentUserId();             
  if (!userId) return unauthenticated();

  let body: unknown;                                
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { error: { code: "BAD_JSON", message: "Body must be valid JSON" } },
      { status: 400 }
    );
  }

  const parsed = CreateUser.safeParse(body);       
  if (!parsed.success) {
    return Response.json(
      { error: { code: "VALIDATION", message: parsed.error.issues[0]?.message ?? "Invalid input" } },
      { status: 400 }
    );
  }
try{
  const user = await createMe(userId, parsed.data); 
  return Response.json({ user }, { status: 201 });  
} catch(err){
  if((err as{code?:string}).code==="P2002"){
    return Response.json(
      { error: { code: "CONFLICT", message: "Profile or Email already exists" } },
    { status: 409 }
    );
  }
  return serverError();
}
}