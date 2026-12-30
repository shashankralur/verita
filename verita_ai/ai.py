from threading import Lock

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL = "Qwen/Qwen2.5-Coder-1.5B-Instruct"
DEVICE = "mps" if torch.backends.mps.is_available() else "cpu"

# Loaded once, when the backend starts. Half precision saves memory on Apple chips.
tokenizer = AutoTokenizer.from_pretrained(MODEL)
model = AutoModelForCausalLM.from_pretrained(
    MODEL, dtype=torch.float16 if DEVICE == "mps" else torch.float32
).to(DEVICE)
lock = Lock()


def generate(messages, max_tokens):
    inputs = tokenizer.apply_chat_template(
        messages, add_generation_prompt=True, return_dict=True, return_tensors="pt"
    ).to(DEVICE)
    with lock:
        output = model.generate(**inputs, max_new_tokens=max_tokens, do_sample=False)
    new_tokens = output[0][inputs["input_ids"].shape[1]:]
    return tokenizer.decode(new_tokens, skip_special_tokens=True).strip()


def summarize(diff):
    """Explain one commit's change. The AI sees only the changed lines."""
    return generate(
        [
            {"role": "system", "content": "Explain in one short sentence what changed in the code. "
                                          "Lines starting with - are old, + are new. Do not guess reasons."},
            {"role": "user", "content": diff},
        ],
        60,
    )
