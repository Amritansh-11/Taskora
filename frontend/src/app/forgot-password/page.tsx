'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { AuthShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const schema = z.object({ email: z.string().email('Enter a valid email address') });
type FormValues = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: FormValues) => {
    try {
      await api('/api/auth/forgot-password', { method: 'POST', body: data, skipAuth: true });
      setSent(true);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <AuthShell>
      <Card className="rounded-lg border bg-card shadow-sm">
        <CardHeader className="space-y-1.5 pb-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Account recovery
          </p>
          <CardTitle className="font-serif text-3xl font-normal tracking-tight">
            Reset your password
          </CardTitle>
          <CardDescription>
            We&apos;ll email you a link to set a new Taskora password.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sent ? (
            <div className="rounded-md border bg-muted/40 p-4 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-5 w-5 text-foreground" />
              <p className="text-sm font-medium text-foreground">Check your inbox</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                If an account exists for that email, a reset link has been sent.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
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
              <Button
                type="submit"
                className="w-full rounded-md font-mono text-xs tracking-wide transition-transform active:scale-[0.98]"
                disabled={isSubmitting}
              >
                {isSubmitting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                {isSubmitting ? 'Sending…' : 'Send reset link'}
              </Button>
            </form>
          )}
          <p className="mt-5 text-center text-sm text-muted-foreground">
            <Link
              href="/login"
              className="font-medium text-foreground underline underline-offset-4 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              Back to login
            </Link>
          </p>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
