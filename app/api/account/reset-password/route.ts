import { NextRequest, NextResponse } from 'next/server';
import { getUserByResetToken, updateUserPassword } from '@/lib/user-service';
import { hash } from 'bcryptjs';
import { accountPasswordSchema } from '@/lib/validation';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { token, password } = body;

    if (!token || !password) {
      return NextResponse.json({ message: 'Token et nouveau mot de passe sont requis.' }, { status: 400 });
    }

    const passwordValidation = accountPasswordSchema.safeParse(password);
    if (!passwordValidation.success) {
      return NextResponse.json(
        { message: passwordValidation.error.errors[0]?.message || 'Mot de passe invalide.' },
        { status: 400 }
      );
    }

    // 1. Validate the token and get user
    const user = await getUserByResetToken(token);

    if (!user) {
      return NextResponse.json({ message: 'Token invalide ou expiré.' }, { status: 400 });
    }

    // 2. Hash the new password
    const hashedPassword = await hash(passwordValidation.data, 10);

    // 3. Update the user's password and clear the reset token
    const success = await updateUserPassword(user.id, hashedPassword, token);

    if (success) {
      return NextResponse.json({ message: 'Mot de passe réinitialisé avec succès.' }, { status: 200 });
    } else {
      return NextResponse.json({ message: 'Token invalide ou expiré.' }, { status: 400 });
    }

  } catch (error) {
    console.error("Error in reset-password handler:", error);
    return NextResponse.json({ message: 'Une erreur interne s\'est produite.' }, { status: 500 });
  }
}
