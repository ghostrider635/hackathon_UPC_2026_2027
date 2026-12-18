import { zodResolver } from '@hookform/resolvers/zod';
import { UserPlus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '@/core/domain';
import { Button, InputField, toast } from '@/core/presentation';
import { useRegister } from '../../application/hooks/useAuth';
import { AuthShell } from '../components/AuthShell';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { registerSchema, type RegisterForm } from '../forms/auth.schemas';

export function RegisterPage() {
  const navigate = useNavigate();
  const registerMutation = useRegister();
  const { register, handleSubmit, watch, formState } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', username: '', password: '', confirm: '' },
  });
  const password = watch('password');

  const onSubmit = handleSubmit(({ fullName, email, username, password: pw }) =>
    registerMutation.mutate(
      { fullName, email, username, password: pw },
      {
        onSuccess: () => {
          toast.success('Compte créé', 'Vous pouvez maintenant vous connecter.');
          navigate('/login', { replace: true });
        },
      },
    ),
  );

  return (
    <AuthShell>
      <h2 className="text-2xl font-semibold">Ouvrir un compte</h2>
      <p className="mt-1 text-sm text-muted">Quelques informations suffisent pour démarrer.</p>
      {registerMutation.isError && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-neutral-200"
        >
          {errorMessage(registerMutation.error)}
        </p>
      )}
      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <InputField
          label="Nom complet"
          autoComplete="name"
          {...register('fullName')}
          error={formState.errors.fullName?.message}
        />
        <InputField
          label="Adresse e-mail"
          type="email"
          autoComplete="email"
          {...register('email')}
          error={formState.errors.email?.message}
        />
        <InputField
          label="Identifiant"
          autoComplete="username"
          {...register('username')}
          error={formState.errors.username?.message}
        />
        <InputField
          label="Mot de passe"
          type="password"
          autoComplete="new-password"
          {...register('password')}
          error={formState.errors.password?.message}
        />
        <PasswordStrengthMeter password={password} />
        <InputField
          label="Confirmation"
          type="password"
          autoComplete="new-password"
          {...register('confirm')}
          error={formState.errors.confirm?.message}
        />
        <label className="flex items-start gap-2 text-xs text-muted">
          <input type="checkbox" className="mt-0.5 accent-[#FFD400]" {...register('terms')} />
          J’accepte les conditions générales et la politique de confidentialité de RawSecure.
        </label>
        {formState.errors.terms && <p className="text-xs text-danger">{formState.errors.terms.message}</p>}
        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={registerMutation.isPending}
          icon={<UserPlus className="h-4 w-4" />}
        >
          Créer mon compte
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        Déjà client ?{' '}
        <Link to="/login" className="font-medium text-gold hover:text-gold-soft">
          Se connecter
        </Link>
      </p>
    </AuthShell>
  );
}
