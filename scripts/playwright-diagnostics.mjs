/**
 * Collect the small set of page facts that distinguishes a script timing bug
 * from an application regression: where we are, which accessible buttons
 * exist, and what the stage says.
 */
export async function collectPageDiagnostics(page) {
  const accessibleButtonNames = []
  for (const button of await page.getByRole('button').all()) {
    const snapshot = (await button.ariaSnapshot()).trim()
    const match = snapshot.match(/^-\s+button\s+"(.*)"$/)
    accessibleButtonNames.push(match ? match[1] : snapshot)
  }

  const main = page.getByRole('main', { name: '歌词海报舞台' })
  const mainCount = await main.count()
  return {
    url: page.url(),
    title: await page.title(),
    accessibleButtonNames,
    pauseButtonCount: await page.getByRole('button', { name: '暂停' }).count(),
    continueButtonCount: await page.getByRole('button', { name: '继续播放' }).count(),
    replayButtonCount: await page.getByRole('button', { name: '重播' }).count(),
    mainText: mainCount > 0 ? await main.first().innerText() : null,
  }
}

export async function logPageDiagnostics(page, label) {
  const diagnostics = await collectPageDiagnostics(page)
  console.log(JSON.stringify({ label, ...diagnostics }, null, 2))
  return diagnostics
}

/**
 * Run a script action and, when it throws, print page diagnostics before
 * rethrowing so the failure report shows the actual page state.
 */
export async function withFailureDiagnostics(page, label, action) {
  try {
    return await action()
  } catch (error) {
    try {
      await logPageDiagnostics(page, `${label} failure diagnostics`)
    } catch (diagnosticError) {
      console.error('Could not collect page diagnostics:', diagnosticError)
    }
    throw error
  }
}
