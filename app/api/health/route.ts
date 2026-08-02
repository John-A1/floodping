import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ status: "healthy", service: "floodping-api", time: new Date().toISOString() });
}
