import express from 'express';
import OpenAI from 'openai';
import dotenv from 'dotenv';
import cors from 'cors';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static(join(__dirname, 'public')));

// =============================================
// Prompts
// =============================================

const ANALYZE_PROMPT_BASE = `你是一个专业的需求分析与任务拆解专家。用户会给你文本内容，可能包括：
- 用户自己输入的说明或问题
- 用户上传的文档（PDF、Word等）的完整内容（会以【文件: xxx】标记）
- 截图或图片

**极其重要：如果用户上传了文档，你必须仔细阅读文档的每一行内容，基于文档的实际内容来分析和拆解任务。不要让用户自己去查文档或去网上搜索——文档内容已经完整提供给你了，你要直接引用和使用文档中的具体信息（表单字段名、条款编号、具体要求等）来生成任务步骤。**

你需要：
1. **仔细阅读所有提供的内容**：包括用户输入和文档全文，理解其中的具体要求和细节。
2. **提取核心需求**：从内容中提炼出最关键的需求点。
3. **识别用户需要完成的部分**：明确哪些事情需要用户亲自去做。
4. **任务拆解**：基于文档中的具体内容，将任务拆解为可执行步骤。步骤中要引用文档里的具体字段、条款、要求等，不要笼统地说"查看文档"。

请严格按照以下 JSON 格式返回（不要包含任何其他内容，只返回纯 JSON）：

{
  "summary": "一句话概括这段文本的核心内容",
  "core_requirements": [
    {
      "id": "req_1",
      "title": "需求标题",
      "description": "需求描述"
    }
  ],
  "task_groups": [
    {
      "id": "group_1",
      "title": "任务组标题（对应某个需求或职责领域）",
      "tasks": [
        {
          "id": "task_1_1",
          "title": "最小步骤描述",
          "priority": "high/medium/low",
          "source": "从原文中摘录的依据原句，如果是AI根据上下文推断补充的则写'AI推断：推断理由'"
        }
      ]
    }
  ]
}

注意：
- priority 根据紧急程度和依赖关系判断
- 任务按照执行的逻辑顺序排列
- **重要：如果原文中包含 URL 链接（如 http://... 或 https://...），必须在拆解后的任务标题中原样保留这些链接，不得省略或改写**
- **重要：每个 task 必须包含 source 字段。如果该任务直接来源于原文，请摘录原文中的对应原句（尽量完整）；如果是你根据上下文逻辑推断补充的步骤，请写"AI推断：" 加上推断理由**
- 所有内容用中文回复`;

const ANALYZE_DEPTH_HINT = {
  quick: '\n\n**当前模式：快速拆解。每个任务组只需要 3-5 个关键步骤，不需要拆得太细。步骤粒度可以更大，侧重于关键行动点。每个 task 可以是 1-2 小时的操作。**',
  deep: '\n\n**当前模式：深度拆解。拆解要足够细粒度，每个 task 应该是一个人在 30 分钟内可以完成的动作。尽可能拆解到最小可执行单元。**'
};

const EXPAND_PROMPT = `你是一个任务拆解专家。用户会给你一个任务描述，请将它进一步拆解为更细粒度的子步骤。

如果用户提供了【现有步骤】，说明这个任务之前已经被拆解过。你需要：
- 审视所有现有步骤，判断哪些仍然有效、哪些已过时或不再需要
- 标记为 🔒 的步骤是用户锁定的，**必须原样保留，不得修改、删除或调整其内容和位置**
- 标记为 ✅ 的步骤是用户已经完成的，保留它们并在返回时标记 "done": true
- 删除不再需要的过时步骤（但不得删除 🔒 锁定的步骤）
- 添加新的必要步骤
- 返回一份完整的、更新后的步骤清单

每个子步骤应该是一个具体、明确、可在 15 分钟内完成的操作。

请严格按照以下 JSON 格式返回（不要包含任何其他内容，只返回纯 JSON）：

{
  "sub_tasks": [
    {
      "id": "sub_1",
      "title": "子步骤描述",
      "priority": "high/medium/low",
      "done": false,
      "locked": false,
      "source": "依据来源"
    }
  ]
}

注意：
- 按执行的逻辑顺序排列
- 每一步必须是可直接行动的
- 已完成的步骤设置 "done": true
- 🔒 锁定的步骤设置 "locked": true，且内容必须与用户提供的完全一致
- **重要：如果任务描述或现有步骤中包含 URL 链接，必须在输出中原样保留，不得省略或改写**
- **每个 sub_task 必须包含 source 字段：如果来源于用户提供的任务描述或补充内容，摘录原文对应语句；如果是 AI 推断补充的步骤，写"AI推断：推断理由"；如果是锁定步骤原样保留的，写"用户锁定"**
- 所有内容用中文回复`;

const HOWTO_PROMPT = `你是一个实操指导专家。用户会给你一个任务，请告诉用户：

1. **具体做法**：分步骤说明怎么做，给出清晰可执行的操作指引
2. **推荐工具/网站**：如果有相关的工具、网站、平台可以帮助完成，请列出名称和网址
3. **注意事项**：完成这个任务时需要注意的关键点

请严格按照以下 JSON 格式返回（不要包含任何其他内容，只返回纯 JSON）：

{
  "steps": [
    "第一步：具体操作描述",
    "第二步：具体操作描述"
  ],
  "resources": [
    {
      "name": "工具/网站名称",
      "url": "https://...",
      "description": "简要说明"
    }
  ],
  "tips": [
    "注意事项1",
    "注意事项2"
  ]
}

注意：
- 步骤要具体到可以直接照着做
- 网址必须是真实存在的
- 所有内容用中文回复`;

// =============================================
// Helper: create API client
// =============================================

function createDeepSeekClient(apiKey) {
  return new OpenAI({
    apiKey,
    baseURL: 'https://api.deepseek.com'
  });
}

function createOpenAIClient(apiKey) {
  return new OpenAI({ apiKey });
}

function handleApiError(err, res, provider) {
  console.error(`${provider} API Error:`, err.message);
  if (err.status === 401) {
    return res.status(401).json({ error: `${provider} API Key 无效，请检查后重试` });
  }
  if (err.status === 429) {
    return res.status(429).json({ error: `${provider} API 调用频率超限，请稍后重试` });
  }
  res.status(500).json({ error: `${provider} 调用失败: ${err.message}` });
}

// =============================================
// Document parsing utility
// =============================================

async function extractDocumentText(doc) {
  const { name, data } = doc;
  const base64 = data.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(base64, 'base64');
  const ext = (name || '').toLowerCase();

  if (ext.endsWith('.pdf')) {
    const result = await pdfParse(buffer);
    return result.text || '';
  }
  if (ext.endsWith('.docx') || ext.endsWith('.doc')) {
    const result = await mammoth.extractRawText({ buffer });
    return result.value || '';
  }
  return '';
}

async function parseAllDocuments(documents) {
  if (!documents || !documents.length) return '';
  const parts = [];
  for (const doc of documents) {
    try {
      const text = await extractDocumentText(doc);
      console.log(`📄 解析文件「${doc.name}」: 提取到 ${text.length} 字符`);
      if (text.trim()) parts.push(`【文件: ${doc.name}】\n${text.trim()}`);
      else parts.push(`【文件: ${doc.name}】（文件内容为空或无法提取文字，可能是扫描件PDF）`);
    } catch (e) {
      console.error(`❌ 解析文件「${doc.name}」失败:`, e.message);
      parts.push(`【文件: ${doc.name}】（解析失败: ${e.message}）`);
    }
  }
  return parts.join('\n\n');
}

// =============================================
// POST /api/analyze  —  DeepSeek 初始分析
// =============================================

app.post('/api/analyze', async (req, res) => {
  const { text, deepseekKey, openaiKey, images, documents, mode } = req.body;

  const hasImages = images && images.length > 0;
  const hasDocs = documents && documents.length > 0;

  if ((!text || !text.trim()) && !hasImages && !hasDocs) {
    return res.status(400).json({ error: '请输入文本、上传文件或提供图片' });
  }

  const depthHint = ANALYZE_DEPTH_HINT[mode] || ANALYZE_DEPTH_HINT.deep;
  const systemPrompt = ANALYZE_PROMPT_BASE + depthHint;

  try {
    let docText = '';
    if (hasDocs) {
      docText = await parseAllDocuments(documents);
    }

    let combinedText = '';
    if (text && text.trim()) combinedText += `【用户说明】\n${text.trim()}\n\n`;
    if (docText) combinedText += `【以下是用户上传的文档完整内容，请仔细阅读每一行】\n\n${docText}`;
    if (!combinedText.trim()) combinedText = text || '';
    let completion;

    if (hasImages) {
      const key = openaiKey || process.env.OPENAI_API_KEY;
      if (!key) return res.status(400).json({ error: '含图片时需要 OpenAI API Key（GPT-4o 视觉）' });

      const client = createOpenAIClient(key);
      const contentParts = [];
      if (combinedText.trim()) contentParts.push({ type: 'text', text: combinedText });
      for (const img of images) {
        contentParts.push({ type: 'image_url', image_url: { url: img } });
      }

      completion = await client.chat.completions.create({
        model: process.env.OPENAI_MODEL || 'gpt-4o',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: contentParts }
        ],
        temperature: 0.3,
        response_format: { type: 'json_object' }
      });
    } else {
      const key = deepseekKey || process.env.DEEPSEEK_API_KEY;
      if (!key) return res.status(400).json({ error: '请提供 DeepSeek API Key' });

      const client = createDeepSeekClient(key);
      completion = await client.chat.completions.create({
        model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: combinedText }
        ],
        temperature: 0.3,
        response_format: { type: 'json_object' }
      });
    }

    const content = completion.choices[0].message.content;
    const result = JSON.parse(content);
    res.json({ success: true, data: result, provider: hasImages ? 'OpenAI' : 'DeepSeek' });
  } catch (err) {
    handleApiError(err, res, hasImages ? 'OpenAI' : 'DeepSeek');
  }
});

// =============================================
// POST /api/expand  —  OpenAI 子任务再拆解
// =============================================

app.post('/api/expand', async (req, res) => {
  const { taskTitle, openaiKey, existingSteps } = req.body;

  if (!taskTitle) {
    return res.status(400).json({ error: '缺少任务描述' });
  }

  const key = openaiKey || process.env.OPENAI_API_KEY;
  if (!key) {
    return res.status(400).json({ error: '请提供 OpenAI API Key' });
  }

  let userMsg = `请拆解这个任务：${taskTitle}`;
  if (existingSteps && existingSteps.length > 0) {
    userMsg += `\n\n【现有步骤】\n${existingSteps.map(s => {
      let prefix = s.done ? '✅' : '⬜';
      if (s.locked) prefix += '🔒';
      return `${prefix} ${s.title}`;
    }).join('\n')}\n\n请根据以上信息输出一份完整的、更新后的步骤清单。🔒 标记的步骤必须原样保留。`;
  }

  try {
    const client = createOpenAIClient(key);

    const completion = await client.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o',
      messages: [
        { role: 'system', content: EXPAND_PROMPT },
        { role: 'user', content: userMsg }
      ],
      temperature: 0.3,
      response_format: { type: 'json_object' }
    });

    const content = completion.choices[0].message.content;
    const result = JSON.parse(content);

    res.json({ success: true, data: result });
  } catch (err) {
    handleApiError(err, res, 'OpenAI');
  }
});

// =============================================
// POST /api/howto  —  OpenAI 查询做法
// =============================================

app.post('/api/howto', async (req, res) => {
  const { taskTitle, openaiKey } = req.body;

  if (!taskTitle) {
    return res.status(400).json({ error: '缺少任务描述' });
  }

  const key = openaiKey || process.env.OPENAI_API_KEY;
  if (!key) {
    return res.status(400).json({ error: '请提供 OpenAI API Key' });
  }

  try {
    const client = createOpenAIClient(key);

    const completion = await client.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o',
      messages: [
        { role: 'system', content: HOWTO_PROMPT },
        { role: 'user', content: `请告诉我怎么做这个任务：${taskTitle}` }
      ],
      temperature: 0.4,
      response_format: { type: 'json_object' }
    });

    const content = completion.choices[0].message.content;
    const result = JSON.parse(content);

    res.json({ success: true, data: result });
  } catch (err) {
    handleApiError(err, res, 'OpenAI');
  }
});

// =============================================
// POST /api/context-expand  —  补充内容后继续拆解
// =============================================

const CONTEXT_EXPAND_PROMPT = `你是一个任务拆解专家。用户有一个待办任务，他找到了与这个任务相关的补充信息（可能是网页内容、文档、截图等）。

请根据用户提供的【原始任务】、【补充内容】以及【现有步骤】（如果有的话），输出一份完整的、更新后的子步骤清单。

如果存在【现有步骤】，你需要：
- 综合新的补充内容，重新评估所有步骤
- 标记为 🔒 的步骤是用户锁定的，**必须原样保留，不得修改、删除或调整其内容和位置**
- 删除因为新信息而变得不再需要或过时的步骤（但不得删除 🔒 锁定的步骤）
- 修改因为新信息而需要调整的步骤（但不得修改 🔒 锁定的步骤）
- 添加由新信息引出的新步骤
- 已标记为 ✅ 的步骤是用户已经完成的，保留它们并标记 "done": true
- 最终返回的是一份完整的、替代旧清单的新清单

请严格按照以下 JSON 格式返回（不要包含任何其他内容，只返回纯 JSON）：

{
  "sub_tasks": [
    {
      "id": "sub_1",
      "title": "子步骤描述",
      "priority": "high/medium/low",
      "done": false,
      "locked": false,
      "source": "依据来源"
    }
  ]
}

注意：
- 根据补充内容提炼出用户真正需要做的事情
- 拆解要足够细粒度，每步 15 分钟内可完成
- 按执行的逻辑顺序排列
- 每一步必须是可直接行动的
- 已完成的步骤设置 "done": true
- 🔒 锁定的步骤设置 "locked": true，且内容必须与用户提供的完全一致
- 如果补充内容是一个网页/文档，提取其中对用户有用的行动项
- **重要：如果任务描述、补充内容或现有步骤中包含 URL 链接，必须在输出中原样保留，不得省略或改写**
- **每个 sub_task 必须包含 source 字段：如果来源于原始任务描述，摘录原文；如果来源于补充内容，摘录补充内容的对应语句并标注"补充内容："前缀；如果是 AI 推断，写"AI推断：推断理由"；如果是锁定步骤，写"用户锁定"**
- 所有内容用中文回复`;

app.post('/api/context-expand', async (req, res) => {
  const { taskTitle, text, images, deepseekKey, openaiKey, existingSteps } = req.body;

  if (!taskTitle) {
    return res.status(400).json({ error: '缺少原始任务描述' });
  }
  if (!text && (!images || images.length === 0)) {
    return res.status(400).json({ error: '请输入补充内容或上传图片' });
  }

  const hasImages = images && images.length > 0;
  const provider = hasImages ? 'OpenAI' : 'DeepSeek';

  let userContent = `【原始任务】${taskTitle}\n\n【补充内容】\n${text || '（见图片）'}`;
  if (existingSteps && existingSteps.length > 0) {
    userContent += `\n\n【现有步骤】\n${existingSteps.map(s => {
      let prefix = s.done ? '✅' : '⬜';
      if (s.locked) prefix += '🔒';
      return `${prefix} ${s.title}`;
    }).join('\n')}\n\n请综合补充内容和现有步骤，输出一份完整的、更新后的步骤清单。删除过时的，保留有效的，添加新的。🔒 标记的步骤必须原样保留。`;
  }

  try {
    let completion;

    if (hasImages) {
      const key = openaiKey || process.env.OPENAI_API_KEY;
      if (!key) return res.status(400).json({ error: '含图片时需要 OpenAI API Key（支持视觉）' });

      const client = createOpenAIClient(key);
      const contentParts = [{ type: 'text', text: userContent }];
      for (const img of images) {
        contentParts.push({
          type: 'image_url',
          image_url: { url: img }
        });
      }

      completion = await client.chat.completions.create({
        model: process.env.OPENAI_MODEL || 'gpt-4o',
        messages: [
          { role: 'system', content: CONTEXT_EXPAND_PROMPT },
          { role: 'user', content: contentParts }
        ],
        temperature: 0.3,
        response_format: { type: 'json_object' }
      });
    } else {
      const key = deepseekKey || process.env.DEEPSEEK_API_KEY;
      if (!key) return res.status(400).json({ error: '请提供 DeepSeek API Key' });

      const client = createDeepSeekClient(key);
      completion = await client.chat.completions.create({
        model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
        messages: [
          { role: 'system', content: CONTEXT_EXPAND_PROMPT },
          { role: 'user', content: userContent }
        ],
        temperature: 0.3,
        response_format: { type: 'json_object' }
      });
    }

    const content = completion.choices[0].message.content;
    const result = JSON.parse(content);
    res.json({ success: true, data: result, provider });
  } catch (err) {
    handleApiError(err, res, provider);
  }
});

// =============================================
// Fallback
// =============================================

app.get('*', (req, res) => {
  res.sendFile(join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n  ⚡ Neiled.AI is running at http://localhost:${PORT}\n`);
});
