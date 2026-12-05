export interface BotModel { ref: string; name: string; providerName?: string }
/** 执行器由正式模型引用推导，Magpie 是模型服务，不能当成执行器。 */
export const engineOfModel = (ref?: string): string => ref?.startsWith('local-') ? ref.split('/')[0] : 'dsh'
export function engineOptions(models: BotModel[]): { value: string; label: string }[] {
  const options = new Map([['dsh', 'DSH']])
  for (const model of models) {
    const engine = engineOfModel(model.ref)
    if (engine !== 'dsh') options.set(engine, model.providerName || (engine === 'local-codex-cli' ? 'Codex CLI' : engine))
  }
  return [...options].map(([value, label]) => ({ value, label }))
}
export const modelsForEngine = <T extends BotModel>(models: T[], engine: string): T[] => models.filter(model => engineOfModel(model.ref) === engine)
export function modelForEngine(models: BotModel[], engine: string, fallback?: string): string | undefined {
  const choices = modelsForEngine(models, engine)
  return choices.find(model => model.ref === `${engine}/default`)?.ref
    ?? choices.find(model => model.ref === fallback)?.ref ?? choices[0]?.ref
}
export const initialFolder = (current: string, info: { team?: string }): string => current.trim() || info.team || ''
export const selectableFolder = (path: string, listing: { path: string } | null, online: boolean): boolean => online && !!listing && path.trim() === listing.path
