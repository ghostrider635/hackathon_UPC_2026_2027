import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, LogIn, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { errorMessage, isAppError } from '@/core/domain';
import { Button, InputField } from '@/core/presentation';
import { homePathFor } from '../../domain/entities/user';
import { useLogin } from '../../application/hooks/useAuth';
import { LOGOUT_MESSAGES, useSessionStore } from '../../application/session.store';
import { AuthShell } from '../components/AuthShell';
import { loginSchema, type LoginForm } from '../forms/auth.schemas';

export interface DemoAccountHint {
  label: string;
  username: string;
  password: string;
}

export function LoginPage({ demoAccounts = [] }: { demoAccounts?: readonly DemoAccountHint[] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useLogin();
  const logoutReason = useSessionStore((s) => s.logoutReason);
  const [showPassword, setShowPassword] = useState(false);
  const { register, handleSubmit, setValue, formState } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' },
  });

  const from = (location.state as { from?: string } | null)?.from;
  const onSubmit = handleSubmit((values) =>
    login.mutate(values, {
      onSuccess: (session) => {
        const home = homePathFor(session.user.role);
        navigate(from?.startsWith(home) ? from : home, { replace: true });
      },
    }),
  );

  const err = login.error;
  const rateLimited = isAppError(err) && err.kind === 'RATE_LIMITED';

  return (
    <AuthShell>
      <h2 className="text-2xl font-semibold">Connexion</h2>
      <p className="mt-1 text-sm text-muted">Accédez à votre espace sécurisé RawSecure.</p>

      {logoutReason && !err && (
        <div
          role="status"
          className="mt-5 flex gap-2.5 rounded-xl border border-gold/30 bg-gold/5 p-3 text-xs text-gold-soft"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
          {LOGOUT_MESSAGES[logoutReason]}
        </div>
      )}
      {err && (
        <div
          role="alert"
          className="mt-5 flex gap-2.5 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-neutral-200"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
          <span>
            {errorMessage(err)}
            {rateLimited && isAppError(err) && err.retryAfterSeconds
              ? ` Réessayez dans ${Math.ceil(err.retryAfterSeconds / 60)} min.`
              : ''}
          </span>
        </div>
      )}

      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <InputField
          label="Identifiant"
          autoComplete="username"
          autoFocus
          {...register('username')}
          error={formState.errors.username?.message}
        />
        <InputField
          label="Mot de passe"
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          {...register('password')}
          error={formState.errors.password?.message}
          trailing={
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="rounded-md p-1.5 text-muted hover:text-white"
              aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
        />
        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={login.isPending}
          disabled={rateLimited}
          icon={<LogIn className="h-4 w-4" />}
        >
          Se connecter
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        Pas encore client ?{' '}
        <Link to="/register" className="font-medium text-gold hover:text-gold-soft">
          Ouvrir un compte
        </Link>
      </p>

      {demoAccounts.length > 0 && (
        <div className="mt-8 rounded-xl border border-ink-700 bg-ink-900 p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
            Comptes de démonstration
          </p>
          <div className="grid grid-cols-2 gap-2">
            {demoAccounts.map((a) => (
              <button
                key={a.username}
                type="button"
                onClick={() => {
                  setValue('username', a.username, { shouldValidate: true });
                  setValue('password', a.password, { shouldValidate: true });
                }}
                className="rounded-lg border border-ink-700 bg-ink-800 px-3 py-2 text-left text-xs transition-colors hover:border-gold/60"
              >
                <span className="block font-medium text-white">{a.label}</span>
                <span className="text-muted">{a.username}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthShell>
  );
}
