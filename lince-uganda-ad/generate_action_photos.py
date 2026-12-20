import torch, os
from diffusers import AutoPipelineForText2Image
pipe = AutoPipelineForText2Image.from_pretrained("stabilityai/sdxl-turbo", torch_dtype=torch.bfloat16, variant="fp16")
pipe.set_progress_bar_config(disable=True)
STYLE = ", candid action shot, realistic photo, natural light, sharp focus, 35mm photograph, no text"
MAYA = "a Ugandan woman in her 30s with short natural afro hair, wearing a navy blue blazer over a white top"
FAVOR = "a young Ugandan woman with her hair in a neat top bun, wearing a coral pink polo shirt"
FAITH = "a young Ugandan woman wearing a green head wrap and a green apron over a white t-shirt"
SHOP = "a bright modern underwear and vest clothing shop in Kampala"
P = {
 "maya_meeting": f"{MAYA} holding a clipboard and leading a morning meeting with two shop assistants in {SHOP}",
 "maya_poster": f"{MAYA} sticking a colourful sale poster on the glass window of {SHOP}",
 "maya_tablet": f"{MAYA} checking sales numbers on a tablet at the shop counter in {SHOP}",
 "maya_till": f"{MAYA} at the cash register giving a receipt to a customer in {SHOP}",
 "favor_fold": f"{FAVOR} folding underwear and arranging it neatly on a display table in {SHOP}",
 "favor_measure": f"{FAVOR} holding a tape measure and showing a size chart to a female customer in {SHOP}",
 "favor_tags": f"{FAVOR} checking price tags on hanging vests on a rail in {SHOP}",
 "favor_train": f"{FAVOR} explaining something to a young male shop assistant, pointing at shelves in {SHOP}",
 "faith_carry": f"{FAITH} carrying a stack of cardboard boxes in a stockroom",
 "faith_count": f"{FAITH} counting boxes and writing on a clipboard in a stockroom full of shelves",
 "faith_shelf": f"{FAITH} placing a cardboard box on a high shelf in a stockroom",
 "faith_label": f"{FAITH} writing size labels on cardboard boxes with a marker in a stockroom",
}
os.makedirs("img", exist_ok=True)
for k, pr in P.items():
    for seed in (11, 23):
        f = f"img/{k}_{seed}.png"
        if os.path.exists(f): continue
        pipe(prompt=pr + STYLE, num_inference_steps=2, guidance_scale=0.0, width=576, height=704,
             generator=torch.Generator().manual_seed(seed)).images[0].save(f)
import torch, os
from diffusers import AutoPipelineForText2Image
pipe = AutoPipelineForText2Image.from_pretrained("stabilityai/sdxl-turbo", torch_dtype=torch.bfloat16, variant="fp16")
pipe.set_progress_bar_config(disable=True)
STYLE = ", candid action shot, realistic photo, natural light, sharp focus, 35mm photograph, no text"
SHOP = "a bright modern underwear and vest clothing shop in Kampala, Uganda"
SARAH = "a young Ugandan woman with long braids wearing a teal dress"
P = {
 "buy_sarah_pay": f"{SARAH} paying with mobile money on her phone at the counter of {SHOP}",
 "buy_man": f"a Ugandan man in his 40s in a checked shirt choosing a pack of men's vests from a shelf in {SHOP}",
 "buy_mother": f"a Ugandan mother with her young son picking children's underwear packs from a shelf in {SHOP}",
 "buy_student": f"a smiling Ugandan university student, young man in a hoodie, holding a pack of boxer shorts in {SHOP}",
 "buy_elder": f"an older Ugandan woman in a colourful gomesi dress looking at folded cotton vests in {SHOP}",
 "buy_friends": f"two young Ugandan women friends laughing and comparing underwear packs in {SHOP}",
 "buy_leave": f"happy Ugandan customers walking out of {SHOP} carrying shopping bags, sunny Kampala street",
}
for k, pr in P.items():
    for seed in (11, 23):
        f = f"img/{k}_{seed}.png"
        if os.path.exists(f): continue
        pipe(prompt=pr + STYLE, num_inference_steps=2, guidance_scale=0.0, width=576, height=704,
             generator=torch.Generator().manual_seed(seed)).images[0].save(f)
