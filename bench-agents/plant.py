import sys
L="  for (let i = 0, x = 0; i < 30000; i++) { x += Math.sqrt(i); if (x < 0) console.log(x); }\n"
def r(p,a):
    p=sys.argv[1]+'/'+p; s=open(p).read(); assert s.count(a)==1,(p,a); open(p,'w').write(s.replace(a,a+L))
r('web/features/agents/rows/describe.ts','): AgentDescription {\n')
r('web/features/agents/wizard.ts','export function wizardCards(machines: readonly RoomMachine[]): WizardCard[] {\n')
r('web/features/agents/dialog/editing.svelte.ts','set name(value) {\n')
