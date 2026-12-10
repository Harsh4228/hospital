import { NextResponse, type NextRequest } from "next/server";

// Sends visitors without a session to /login before any staff page renders, and logged-in users
// from /login to their dashboard. "/" is the public website, open to everyone. This only reads a hint cookie; the API checks the real tokens on every call.
const SESSION_HINT_COOKIE = "hs_session";
const PUBLIC_PATHS = ["/", "/login", "/guide", "/docs"];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = request.cookies.has(SESSION_HINT_COOKIE);
  // /my/<token>: the page a patient opens from a link the hospital shared with them.
  const isPublic = PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/my/");

  if (!hasSession && !isPublic) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }
  if (hasSession && pathname === "/login") {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Everything except the API proxy, Next internals and files with an extension.
  matcher: ["/((?!api|_next/static|_next/image|.*\\..*).*)"],
};
