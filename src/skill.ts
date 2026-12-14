import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import {
  BUNDLED_SKILL_RANK,
  type SkillCandidate,
  type SkillDefinition,
  type SkillLookupOptions,
  type SkillProvider,
  type SkillRegistry,
} from '@deepseek-ai/dsh-skill'

const SKILL_NAME = 'configure-quota-router'
const PROVIDER_NAME = 'dsh-quota-router'
const SKILL_DESCRIPTION =
  'Configure @liyuk/dsh-quota-router multi-source model routing, quota tiers, peak-hour deprioritization, and fallback chains. 配置多源路由 / 配额路由 / 峰谷避险 / configure quota router / setup model routing / fallback.'

const SKILL_DIR_URL = new URL('../skills/configure-quota-router/', import.meta.url)
const SKILL_FILE_URL = new URL('../skills/configure-quota-router/SKILL.md', import.meta.url)
const SKILL_DIR_PATH = fileURLToPath(SKILL_DIR_URL)
const SKILL_FILE_PATH = fileURLToPath(SKILL_FILE_URL)

function stripFrontmatter(raw: string): string {
  const normalized = raw.startsWith('\uFEFF') ? raw.slice(1) : raw
  const match = normalized.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/)
  if (!match) return normalized
  return normalized.slice(match[0].length).replace(/^(?:\r?\n)+/, '')
}

function createCandidate(): SkillCandidate {
  return {
    name: SKILL_NAME,
    description: SKILL_DESCRIPTION,
    invocation: {
      modelInvocable: true,
      userInvocable: true,
    },
    source: 'bundled',
    provider: PROVIDER_NAME,
    rank: BUNDLED_SKILL_RANK,
    path: SKILL_FILE_PATH,
    resourceBase: {
      kind: 'directory',
      path: SKILL_DIR_PATH,
    },
    locator: SKILL_FILE_PATH,
  }
}

export function bundledSkillProvider(): SkillProvider {
  return {
    name: PROVIDER_NAME,
    async list(options: SkillLookupOptions): Promise<readonly SkillCandidate[]> {
      if (options.signal?.aborted) return []
      return [createCandidate()]
    },
    async get(candidate: SkillCandidate, options: SkillLookupOptions): Promise<SkillDefinition | undefined> {
      if (candidate.name !== SKILL_NAME || options.signal?.aborted) return undefined
      const raw = await readFile(
        SKILL_FILE_URL,
        options.signal === undefined ? 'utf8' : { encoding: 'utf8', signal: options.signal },
      )
      const content = stripFrontmatter(raw)
      return {
        name: candidate.name,
        description: candidate.description,
        invocation: candidate.invocation,
        source: candidate.source,
        provider: candidate.provider,
        ...(candidate.path === undefined ? {} : { path: candidate.path }),
        ...(candidate.resourceBase === undefined ? {} : { resourceBase: candidate.resourceBase }),
        ...(candidate.whenToUse === undefined ? {} : { whenToUse: candidate.whenToUse }),
        ...(candidate.metadata === undefined ? {} : { metadata: candidate.metadata }),
        content,
      }
    },
  }
}

export function registerBundledSkill(ctx: Context): () => void {
  const maybeGet = (ctx as unknown as { get?: (name: string) => unknown }).get
  const skills = typeof maybeGet === 'function'
    ? (maybeGet.call(ctx, 'skills') as SkillRegistry | undefined)
    : undefined
  if (skills === undefined) return () => {}
  const dispose = skills.registerProvider(() => bundledSkillProvider())
  return typeof dispose === 'function' ? dispose : () => {}
}
