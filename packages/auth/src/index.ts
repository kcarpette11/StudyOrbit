// Re-exports the auth/identity layer. currentUserId() reads the Auth.js session.
export { currentUserId } from "./current-user";
export { handlers, auth, signIn, signOut } from "./auth";