### Task 6: Info 命令

**Files:**
- Create: `D:\touzhi\src\commands\info.ts`

**Interfaces:**
- Consumes: `EastMoneyProvider` (Task 2), `formatETFInfo`, `formatStockInfo`, `spinnerStart/Done/Fail` (Task 3)
- Produces: `registerInfoCommand()` — consumed by index.ts (Task 3)

- [ ] **Step 1: 写 commands/info.ts**

```typescript
// src/commands/info.ts
import { Command } from 'commander';
import chalk from 'chalk';
import { EastMoneyProvider } from '../providers/eastmoney.js';
import { formatETFInfo, formatStockInfo, spinnerStart, spinnerDone, spinnerFail } from '../utils/format.js';

const ETF_PREFIXES = ['51', '56', '58', '15', '16', '11', '18'];

function isETFCode(code: string): boolean {
  return ETF_PREFIXES.some(p => code.startsWith(p)) && code.length === 6;
}

export function registerInfoCommand(program: Command): void {
  program
    .command('info')
    .description('查看 ETF 或个股的详细信息')
    .argument('<code>', '6 位代码（ETF 如 512480，个股如 000001）')
    .action(async (code: string) => {
      const provider = new EastMoneyProvider();

      if (!/^\d{6}$/.test(code)) {
        console.log(chalk.red('请输入 6 位数字代码'));
        process.exit(1);
      }

      try {
        if (isETFCode(code)) {
          spinnerStart(`正在获取 ETF ${code} 详情`);
          const info = await provider.getETFInfo(code);
          spinnerDone(`ETF ${info.name}`);
          console.log(formatETFInfo(info));
        } else {
          spinnerStart(`正在获取个股 ${code} 详情`);
          const info = await provider.getStockInfo(code);
          spinnerDone(`个股 ${info.name}`);
          console.log(formatStockInfo(info));
        }
      } catch (err: any) {
        spinnerFail(err.message);
        console.error(chalk.red(`错误: ${err.message}`));
        process.exit(1);
      }
    });
}
```

- [ ] **Step 2: 验证编译 + CLI 完整性**

```bash
cd D:\touzhi && npx tsc --noEmit
```

Expected: 无类型错误，三个命令注册完整

- [ ] **Step 3: 快速验证 CLI 输出**

```bash
cd D:\touzhi && npx tsx src/index.ts --help
```

Expected: 显示命令列表 (sector, screen, info)

```bash
cd D:\touzhi && npx tsx src/index.ts sector --help
```

Expected: 显示 sector 命令的选项说明

```bash
cd D:\touzhi && npx tsx src/index.ts screen --help
```

Expected: 显示 screen 命令的选项说明

- [ ] **Step 4: 提交**

```bash
cd D:\touzhi && git add -A && git commit -m "feat: touzhi info 命令"
```

---

