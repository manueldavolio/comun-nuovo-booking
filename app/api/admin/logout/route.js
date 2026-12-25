import { NextResponse } from 'next/server';

export async function POST(request) {
  if(request.headers.get('origin')!==(request.nextUrl?.origin || new URL(request.url).origin)) {
    return NextResponse.json({error:'Origine non autorizzata'},{status:403});
  }
  const response=NextResponse.json({ok:true},{headers:{'Cache-Control':'private, no-store'}});
  response.cookies.set('admin_auth','',{
    httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:0
  });
  return response;
}
