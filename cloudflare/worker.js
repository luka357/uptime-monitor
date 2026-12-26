// The timer of the project. Cloudflare runs this every 12 minutes (see wrangler.jsonc).
// It only says "check now": Django does the checking, saving and alerting.
export default {
  async scheduled(event, env) {
    const response = await fetch(env.RUN_CHECKS_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RUN_CHECKS_TOKEN}` },
    })
    // An error here marks this run as failed in Cloudflare, so we can see it there.
    if (!response.ok) throw new Error(`run-checks answered HTTP ${response.status}`)
    const checks = await response.json()
    console.log(`Checked ${checks.length} site(s), ${checks.filter((c) => !c.is_up).length} down`)
  },
}
