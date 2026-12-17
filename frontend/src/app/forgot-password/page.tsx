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

const schema = z.object({ email: z.string().email('Please enter a valid email address') });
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
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-4xl">Reset your password</CardTitle>
          <CardDescription>We&apos;ll email you a link to set a new Taskora. password.</CardDescription>
        </CardHeader>
        <CardContent>
          {sent ? (
            <div className="sketch-card bg-[#b2f2bb] p-4 text-center text-[#1e1e1e]">
              <CheckCircle2 className="mx-auto mb-2 h-6 w-6" />
              <p className="text-sm font-bold">Check your inbox</p>
              <p className="mt-1 text-xs font-medium">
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
                  {...register('email')}
                />
                {errors.email && (
                  <p id="email-error" role="alert" className="text-xs font-semibold text-[#c92a2a] dark:text-[#ff8787]">
                    {errors.email.message}
                  </p>
                )}
              </div>
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isSubmitting ? 'Sending…' : 'Send reset link'}
              </Button>
            </form>
          )}
          <p className="mt-5 text-center text-sm text-muted-foreground">
            <Link
              href="/login"
              className="font-semibold text-[#6965db] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6965db] rounded"
            >
              Back to login
            </Link>
          </p>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
