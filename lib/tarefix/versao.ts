/** Identificador da versão publicada (muda a cada deploy). Só no servidor. */
export function versaoPublicada(): string {
  return process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || 'local'
}
