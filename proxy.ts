import { NextResponse, type NextRequest } from "next/server";

// /BARRACAO (ou qualquer variação de maiúsculas) cai em /barracao.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.toLowerCase() === "/barracao" && pathname !== "/barracao") {
    return NextResponse.redirect(new URL("/barracao", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/BARRACAO", "/Barracao", "/barracao"],
};
