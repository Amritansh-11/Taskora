'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Check, Eye, EyeOff, Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { AuthShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const schema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().email('Enter a valid email address'),
  password: z
    .string()
    .min(8, 'Must be at least 8 characters')
    .max(128)
    .refine((p) => /[A-Z]/.test(p), 'Needs an uppercase letter')
    .refine((p) => /[a-z]/.test(p), 'Needs a lowercase letter')
    .refine((p) => /[0-9]/.test(p), 'Needs a number'),
});

type FormValues = z.infer<typeof schema>;

export default function RegisterPage() {
  const router = useRouter();
  const setAccessToken = useAuth((s) => s.setAccessToken);
  const setUser = useAuth((s) => s.setUser);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const { register, handleSubmit, watch, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
  });

  const passwordVal = watch('password') ?? '';
  const checks = [
    { label: '8+ characters', met: passwordVal.length >= 8 },
    { label: 'Uppercase', met: /[A-Z]/.test(passwordVal) },
    { label: 'Lowercase', met: /[a-z]/.test(passwordVal) },
    { label: 'Number', met: /[0-9]/.test(passwordVal) },
  ];

  const onSubmit = async (data: FormValues) => {
    setLoading(true);
    try {
      const result = await api<{ accessToken: string; user: { id: string; email: string; name: string } }>(
        '/api/auth/register',
        { method: 'POST', body: data, skipAuth: true },
      );
      setAccessToken(result.accessToken);
      setUser({ _id: result.user.id, name: result.user.name, email: result.user.email });
      router.replace('/dashboard');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <Card className="rounded-lg border bg-card shadow-sm">
        <CardHeader className="space-y-1.5 pb-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Get started
          </p>
          <CardTitle className="font-serif text-3xl font-normal tracking-tight">
            Create your account
          </CardTitle>
          <CardDescription>Start collaborating on Taskora in 60 seconds</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                placeholder="Alex Rivera"
                autoComplete="name"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'name-error' : undefined}
                className="rounded-md border border-input bg-background"
                {...register('name')}
              />
              {errors.name && (
                <p id="name-error" role="alert" className="text-xs font-medium text-destructive">
                  {errors.name.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@company.com"
                autoComplete="email"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'email-error' : undefined}
                className="rounded-md border border-input bg-background"
                {...register('email')}
              />
              {errors.email && (
                <p id="email-error" role="alert" className="text-xs font-medium text-destructive">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'password-error' : 'password-hints'}
                  className="rounded-md border border-input bg-background pr-10"
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p id="password-error" role="alert" className="text-xs font-medium text-destructive">
                  {errors.password.message}
                </p>
              )}

              <div id="password-hints" className="grid grid-cols-2 gap-1.5 pt-1 font-mono text-[11px]">
                {checks.map((c) => (
                  <span
                    key={c.label}
                    className={cn(
                      'inline-flex items-center gap-1.5 transition-colors',
                      c.met ? 'text-foreground' : 'text-muted-foreground/70',
                    )}
                  >
                    <Check className={cn('h-3 w-3', c.met ? 'opacity-100' : 'opacity-30')} />
                    {c.label}
                  </span>
                ))}
              </div>
            </div>

            <Button
              type="submit"
              className="w-full rounded-md font-mono text-xs tracking-wide transition-transform active:scale-[0.98]"
              disabled={loading}
            >
              {loading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              {loading ? 'Creating account…' : 'Create account'}
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-muted-foreground">
            Already have an account?{' '}
            <Link
              href="/login"
              className="font-medium text-foreground underline underline-offset-4 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              Log in
            </Link>
          </p>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
