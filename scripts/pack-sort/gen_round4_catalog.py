# -*- coding: utf-8 -*-
"""Round 4 goods catalog → round4_goods.json, art task split, PackSortCatalog.R4.cs, Models patch.

Run from repo root:  python scripts/pack-sort/gen_round4_catalog.py
Idempotent: the Models.cs base file is patched by stable markers; the R4 partial is regenerated.
"""
from pathlib import Path
import json, re, sys

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "PackSort" / "Models" / "PackSortModels.cs"
R4_CS = ROOT / "PackSort" / "Models" / "PackSortCatalog.R4.cs"
OUT_JSON = ROOT / "scripts" / "pack-sort" / "round4_goods.json"
OUT_ART = ROOT / "scripts" / "pack-sort" / "round4_art_tasks.json"

# tier | targetSpec | packCode | sku | 中文名 | English | dims L,W,H | kg | qty | numericKind | labels | blurb
RAW = r"""
basic|XS||wireless_mouse|无线静音鼠标|Wireless Silent Mouse|11,7,4|0.10|1|qty_box|ELEC,BATTERY|2.4G 无线连接 · 静音微动
basic|XS||usb_hub|七合一扩展坞|7-in-1 USB-C Hub|13,5,2|0.09|1|qty_confirm|ELEC,FRAGILE|铝合金机身 · 七口扩展
basic|XS||fitness_band|智能运动手环|Smart Fitness Band|10,4,3|0.08|1|qty_confirm|ELEC,BATTERY|全天心率监测 · 轻量腕带
basic|S||game_controller|无线游戏手柄|Wireless Game Controller|19,14,8|0.62|1|qty_confirm|ELEC,BATTERY|双模连接 · 霍尔摇杆
basic|S||hair_dryer|负离子吹风机|Ionic Hair Dryer|20,13,9|0.85|1|qty_confirm|ELEC,FRAGILE|大风力速干 · 恒温护发
basic|S||travel_kettle|折叠旅行电热水壶|Foldable Travel Kettle|19,13,8|0.95|1|qty_confirm|ELEC,ORIENT|食品级硅胶 · 全球电压
basic|PADDED|PADDED|art_book|精装艺术画册|Hardcover Art Book|24,17,3|0.55|1|qty_box|FRAGILE,VALUABLE|铜版纸彩印 · 典藏装帧
basic|PADDED|PADDED|phone_case|磁吸防摔手机壳|Magnetic Phone Case|18,10,2|0.12|2|qty_confirm|FRAGILE,ORIENT|军工防摔 · 磁吸充电
basic|PADDED|PADDED|silk_scarf|真丝丝巾礼盒|Silk Scarf Gift Set|26,18,5|0.32|1|qty_confirm|VALUABLE,GIFT|桑蚕丝 · 礼盒包装
basic|TUBE|TUBE|calligraphy_scroll|书法卷轴|Calligraphy Scroll|58,9,8|0.35|1|qty_confirm|VALUABLE,FRAGILE,SUN|名家手书 · 锦绫装裱
basic|TUBE|TUBE|yoga_mat|天然橡胶瑜伽垫|Natural Rubber Yoga Mat|62,13,12|1.15|1|qty_confirm|HEAVY,ORIENT|加厚防滑 · 卷装收纳
basic|TUBE|TUBE|desk_mat_roll|超大桌垫卷装|Extended Desk Mat Roll|60,12,12|0.72|1|qty_confirm|ORIENT,FRAGILE|精密锁边 · 卷装发货
basic|M||electric_kettle|恒温电水壶|Temperature Control Kettle|27,19,13|1.6|1|qty_box|ELEC,LIQUID|1.7L 大容量 · 五段控温
basic|M||cookware_set|不粘锅具三件套|Non-stick Cookware Set|28,19,13|3.2|1|none|HEAVY,ORIENT|麦饭石不粘 · 电磁炉通用
basic|M||skincare_mens|男士控油护肤套装|Men's Oil Control Skincare Set|26,18,12|1.1|2|qty_box|LIQUID,FRAGILE,GIFT|洁面 + 爽肤水 + 保湿乳
basic|L||air_fryer|可视化空气炸锅|Visible Air Fryer|38,28,19|5.2|1|qty_box|ELEC,HEAVY,ORIENT|5.5L 大容量 · 无油低脂
basic|L||coffee_machine|半自动意式咖啡机|Espresso Coffee Machine|36,28,18|4.8|1|qty_confirm|ELEC,FRAGILE|20Bar 高压萃取 · 奶泡一体
basic|L||desk_lamp|护眼智能台灯|Smart Eye-Care Desk Lamp|39,26,18|3.4|1|qty_confirm|ELEC,FRAGILE|全光谱护眼 · 无极调光
basic|XL||rice_cooker|智能 IH 电饭煲|Smart IH Rice Cooker|42,34,28|5.8|1|qty_box|ELEC,FRAGILE,ORIENT|4L 球釜内胆 · 柴火饭
basic|XL||standing_lamp|落地阅读灯|Floor Reading Lamp|58,26,24|7.6|1|none|ELEC,FRAGILE|极简落地灯 · 三档色温
basic|XL||pet_carrier|透气宠物出行背包|Breathable Pet Carrier Backpack|48,34,28|3.2|1|qty_confirm|ORIENT|太空舱透气窗 · 可拓展
basic|XXL||camping_tent|自动速开露营帐篷|Pop-up Camping Tent|78,56,44|8.6|1|none|ORIENT|3-4 人自动速开 · 防雨防晒
basic|XXL||office_chair|人体工学办公椅|Ergonomic Office Chair|72,58,42|19.8|1|none|HEAVY,FRAGILE,ORIENT|全网布透气 · 腰托可调
basic|XXL||baby_crib|实木多功能婴儿床|Solid Wood Convertible Crib|76,58,46|23.5|1|none|HEAVY,ORIENT|榉木实木 · 可改书桌
advanced|BAG||tshirt|纯棉印花 T 恤|Cotton Graphic Tee|30,22,4|0.5|2|qty_box|DRY,GIFT|精梳棉 · 环保印花
advanced|BAG||hoodie|城市机能连帽卫衣|Utility Hoodie|33,25,5|0.95|1|qty_confirm|DRY,ORIENT|重磅毛圈 · 宽松剪裁
advanced|BAG||leggings|高弹运动瑜伽裤|High-Stretch Yoga Leggings|28,20,3|0.28|1|qty_box|DRY,GIFT|裸感面料 · 高腰收腹
advanced|BAG||linen_set|水洗亚麻家居服|Washed Linen Loungewear|32,26,5|0.85|1|qty_confirm|DRY,GIFT|亚麻混纺 · 透气亲肤
advanced|BAG||phone_lens|手机磁吸补光镜头|Magnetic Phone Camera Lens|24,18,5|0.30|1|qty_confirm|ELEC,FRAGILE,GIFT|广角微距二合一 · 磁吸快装
advanced|DOC|DOC|insurance_policy|保险单证原件|Insurance Policy Documents|33,24,2|0.28|1|qty_confirm|VALUABLE,DRY,PRIORITY|纸质保单 · 需签收归档
advanced|DOC|DOC|tax_invoice|增值税发票专递|Tax Invoice Envelope|32,22,2|0.20|1|qty_confirm|VALUABLE,DRY,PRIORITY|发票原件 · 防折防潮专递
advanced|DOC|DOC|notarized_deed|公证房产契约|Notarized Property Deed|36,26,3|0.42|1|qty_confirm|VALUABLE,DRY,PRIORITY|公证契约 · 专人签收
advanced|DOC|DOC|diploma|学位证书原件|Diploma Certificate|34,25,2|0.25|1|qty_confirm|VALUABLE,DRY,GIFT|学位证书 · 防潮护封
advanced|COOL|COOL|fresh_berries|空运鲜莓礼盒|Air-Freighted Berry Box|30,24,14|1.6|2|qty_confirm|COLD,FOOD,FRAGILE,PRIORITY|凌晨采摘 · 全程冷链
advanced|COOL|COOL|cheese_plate|进口手工奶酪拼盘|Artisan Cheese Selection|32,26,12|1.9|1|qty_box|COLD,FOOD,ORIENT|六种风味 · 即食拼盘
advanced|COOL|COOL|sashimi_set|冰鲜刺身拼盘|Chilled Sashimi Platter|38,28,16|2.4|1|qty_confirm|COLD,FOOD,ORIENT,PRIORITY|深海直采 · 冰温锁鲜
advanced|COOL|COOL|mooncake_gelato|冰淇淋月饼礼盒|Gelato Mooncake Gift Box|36,28,18|2.6|2|qty_confirm|COLD,FOOD,GIFT,FRAGILE|低糖冰淇淋内馅 · 节日礼赠
advanced|MEGA||electric_bike|折叠锂电助力车|Folding Electric Assist Bike|96,68,58|24.5|1|none|BATTERY,HEAVY,NOSTACK,ORIENT|48V 锂电 · 折叠便携
advanced|MEGA||tool_cabinet|工业级移动工具柜|Industrial Rolling Tool Cabinet|92,64,58|34.0|1|none|HEAVY,NOSTACK|加厚冷轧钢 · 七层抽屉
advanced|XS||earbuds_sport|运动骨传导耳机|Bone Conduction Sports Headphones|14,11,6|0.12|1|qty_confirm|ELEC,BATTERY,STATIC|开放式不入耳 · IP68 防水
advanced|XS||ring_light|便携磁吸补光灯|Pocket Magnetic Fill Light|11,9,3|0.14|1|qty_box|ELEC,BATTERY,FRAGILE|三档色温 · 口袋补光
advanced|S||bluetooth_mic|无线领夹麦克风|Wireless Lavalier Microphone|19,13,7|0.36|1|qty_confirm|ELEC,BATTERY,STATIC|一拖二降噪 · 充电盒套装
advanced|S||handheld_fan|便携涡轮小风扇|Portable Turbo Fan|20,13,8|0.42|1|qty_confirm|ELEC,BATTERY|100 档风力 · 桌面手持两用
advanced|PADDED|PADDED|jewelry_pouch|珠宝绒布收纳包|Velvet Jewelry Travel Pouch|22,15,4|0.25|1|qty_confirm|VALUABLE,GIFT|分区收纳 · 防刮绒布
advanced|PADDED|PADDED|ebook_reader|墨水屏电子书阅读器|E-Ink eBook Reader|19,14,3|0.22|1|qty_confirm|ELEC,BATTERY,FRAGILE,STATIC|6 英寸墨水屏 · 32G 存储
advanced|TUBE|TUBE|gift_wrap_roll|节庆包装纸卷|Festive Wrapping Paper Rolls|60,10,10|0.7|2|qty_box|GIFT,SUN,FRAGILE|五卷装 · 烫金节日图案
advanced|TUBE|TUBE|trekking_poles|碳纤维登山杖|Carbon Trekking Poles|64,12,8|0.68|1|qty_confirm|ORIENT,FRAGILE|三节折叠 · 碳纤维轻量
advanced|M||mini_projector|便携智能投影仪|Portable Smart Projector|24,19,13|1.25|1|qty_confirm|ELEC,FRAGILE|1080P 云台投影 · 自动对焦
advanced|M||bread_maker|全自动面包机|Automatic Bread Maker|29,19,14|2.8|1|qty_box|ELEC,ORIENT|12 种程序 · 智能预约
advanced|L||espresso_grinder|电动磨豆机|Electric Coffee Grinder|34,22,18|3.6|1|qty_box|ELEC,FRAGILE|40 档研磨 · 意式手冲通用
advanced|L||steam_iron|增压蒸汽挂烫机|Pressurized Garment Steamer|38,28,19|4.2|1|qty_confirm|ELEC,LIQUID,ORIENT|双杆立式 · 110g 蒸汽
advanced|XL||robot_vacuum|扫拖一体机器人|Robot Vacuum & Mop|48,38,24|7.2|1|qty_confirm|ELEC,BATTERY,FRAGILE|全能基站 · 自动集尘
advanced|XL||dehumidifier|家用除湿机|Home Dehumidifier|54,32,26|11.2|1|qty_box|ELEC,FRAGILE,HEAVY|日除湿 20L · 静音干衣
advanced|XXL||recliner|电动单人功能沙发|Electric Recliner Armchair|74,58,46|21.5|1|none|HEAVY,ORIENT,NOSTACK|头层牛皮 · 电动可躺
master|CRATE|CRATE|ceramic_vase_set|景德镇手工瓷瓶|Jingdezhen Porcelain Vase Set|46,36,34|6.5|1|qty_confirm|FRAGILE,VALUABLE,SHOCK,INSURE|手工拉坯 · 青花釉里红
master|CRATE|CRATE|violin|手工实木小提琴|Handcrafted Wooden Violin|64,24,12|1.8|1|qty_serial|FRAGILE,VALUABLE,SHOCK,INSURE,ORIENT|云杉面板 · 手工擦漆
master|CRATE|CRATE|sculpture|青铜艺术摆件|Bronze Art Sculpture|42,30,36|9.2|1|qty_confirm|VALUABLE,FRAGILE,SHOCK,INSURE,SIGN|失蜡铸造 · 限量签名
master|CRATE|CRATE|glass_lamp|手工玻璃艺术台灯|Hand-Blown Glass Table Lamp|44,36,38|4.8|1|qty_confirm|FRAGILE,VALUABLE,SHOCK,ORIENT,INSURE|手工吹制玻璃 · 暖光氛围
master|CRATE|CRATE|science_kit|精密光学实验仪器|Precision Optical Lab Instrument|58,42,32|12.6|1|qty_serial|FRAGILE,SHOCK,INSURE,NOSTACK,HEAVY|科研级镜组 · 防震校准
master|HAZ|HAZ|aerosol_paint|专业涂鸦喷漆套装|Graffiti Spray Paint Set|28,20,16|2.8|2|qty_box|FLAMMABLE,HAZMAT,LIQUID|12 色快干丙烯喷漆
master|HAZ|HAZ|lithium_battery_pack|航模锂电池组|RC Lithium Battery Pack|18,12,8|1.2|2|qty_serial|BATTERY,FLAMMABLE,HAZMAT|6S 高倍率 · 防爆外壳
master|HAZ|HAZ|resin_solvent|工业环氧树脂溶剂|Industrial Epoxy Resin Solvent|32,24,22|4.6|1|qty_confirm|FLAMMABLE,LIQUID,HAZMAT|高纯度固化剂 · 密封钢罐
master|HAZ|HAZ|signal_flare|户外求救信号弹套装|Emergency Signal Flare Kit|24,18,12|1.4|2|qty_confirm|FLAMMABLE,HAZMAT,ORIENT|海上救援 · 防水密封罐
master|GIFT|GIFT|perfume_set|法式沙龙香水礼盒|French Niche Perfume Gift Set|30,22,14|1.3|2|qty_confirm|LIQUID,FRAGILE,GIFT,VALUABLE|三支装淡香精 · 丝绒礼盒
master|GIFT|GIFT|gold_bracelet|古法黄金手链|Heritage Gold Bracelet|18,14,8|0.18|1|qty_confirm|VALUABLE,INSURE,SIGN,IDCHECK,SECURITY|足金 999 · 古法錾刻
master|GIFT|GIFT|pearl_necklace|淡水珍珠项链礼盒|Freshwater Pearl Necklace|22,18,10|0.35|1|qty_confirm|VALUABLE,FRAGILE,GIFT,INSURE,IDCHECK|强光近圆珠 · 18K 金扣
master|GIFT|GIFT|luxury_pen|限量鎏金钢笔礼盒|Limited Gilded Fountain Pen Set|26,18,10|0.48|1|qty_serial|VALUABLE,GIFT,SIGN,INSURE|手工雕花笔尖 · 胡桃木礼匣
master|GIFT|GIFT|cashmere_scarf|羊绒披肩礼盒|Cashmere Shawl Gift Box|34,26,12|1.1|1|qty_confirm|GIFT,DRY,SIGN|内蒙古山羊绒 · 手工刺绣
master|GIFT|GIFT|tea_set|大师手作茶具礼盒|Master Ceramic Tea Set|36,26,16|2.8|1|qty_confirm|FRAGILE,GIFT,VALUABLE,ORIENT|汝窑天青釉 · 一壶四杯
master|LUX|LUX|jade_pendant|和田玉平安扣吊坠|Hetian Jade Pendant|14,12,8|0.12|1|qty_confirm|VALUABLE,INSURE,IDCHECK,SECURITY,SIGN|羊脂级白玉 · 附国检证书
master|LUX|LUX|diamond_earrings|天然钻石耳钉|Natural Diamond Stud Earrings|12,12,8|0.06|1|qty_confirm|VALUABLE,INSURE,IDCHECK,SECURITY,SIGN|18K 白金 · 单颗 0.5 克拉
master|LUX|LUX|gold_ingot|投资金条 100g|100g Investment Gold Bar|16,10,6|0.16|1|qty_serial|VALUABLE,INSURE,IDCHECK,SECURITY,SIGN|足金 9999 · 编号收藏证书
master|LUX|LUX|luxury_watch|瑞士机械腕表|Swiss Mechanical Timepiece|16,14,10|0.42|1|qty_confirm|VALUABLE,FRAGILE,INSURE,IDCHECK,SECURITY|蓝宝石镜面 · 自动上链
master|LUX|LUX|ancient_coin|古钱币收藏册|Ancient Coin Collector Album|26,20,8|0.65|1|qty_confirm|VALUABLE,INSURE,IDCHECK,SIGN,SECURITY|评级封装 · 十枚典藏版
master|MEGA||gym_equipment|综合深蹲训练架|Multi-Function Squat Rack|98,72,64|38.0|1|none|HEAVY,NOSTACK,ORIENT|加厚钢材 · 家用力量站
master|MEGA||solid_sofa|意式模块沙发|Italian Modular Sofa|99,78,66|39.0|1|none|HEAVY,NOSTACK,ORIENT|头层磨砂皮 · 双人位模块
master|MEGA||piano_digital|便携数码电钢琴|Portable Digital Piano|94,46,40|16.5|1|none|ELEC,FRAGILE,HEAVY,NOSTACK,ORIENT|88 键重锤手感 · 蓝牙 MIDI
master|COOL|COOL|fresh_oysters|冰镇生蚝礼盒|Chilled Oyster Gift Box|40,30,20|3.2|2|qty_confirm|COLD,PERISH,FOOD,ORIENT|乳山生蚝 · 冰袋直发
master|COOL|COOL|mango_crate|树上熟贵妃芒礼箱|Tree-Ripened Mango Gift Crate|42,32,24|4.5|2|qty_box|COLD,PERISH,FOOD,ORIENT|树上熟采摘 · 航空冷链
master|BAG||designer_hoodie|重磅刺绣限定卫衣|Heavyweight Embroidered Hoodie|33,25,5|1.0|1|qty_confirm|GIFT,DRY,RETURN|460g 重磅棉 · 限量刺绣
master|BAG||vintage_denim|复古水洗牛仔夹克|Vintage Washed Denim Jacket|32,24,5|0.9|1|qty_box|DRY,GIFT,ORIENT|13oz 丹宁 · 做旧水洗
"""

# Catalog facts mirrored for validation (must match PackSortModels.cs).
SPECS = {
    "XS": ([16, 14, 9], 0.8, ""), "S": ([22, 16, 10], 1.5, ""), "BAG": ([35, 28, 6], 1.2, ""),
    "M": ([30, 20, 15], 4.0, ""), "DOC": ([40, 30, 4], 1.0, ""), "L": ([40, 30, 20], 8.0, ""),
    "XL": ([60, 40, 30], 15.0, ""), "XXL": ([80, 60, 50], 25.0, ""), "MEGA": ([100, 80, 70], 40.0, ""),
    "CRATE": ([70, 50, 40], 32.0, "gold"), "PADDED": ([34, 26, 8], 1.0, "padded"),
    "TUBE": ([65, 14, 14], 1.2, "tube"), "COOL": ([50, 40, 40], 12.0, "cold"),
    "HAZ": ([45, 35, 30], 10.0, "hazmat"), "GIFT": ([38, 28, 18], 5.0, "gift"), "LUX": ([45, 35, 25], 8.0, "lux"),
}
SPEC_ORDER = list(SPECS.keys())
TIERS = {
    "basic": ["XS", "S", "PADDED", "TUBE", "M", "L", "XL", "XXL"],
    "advanced": ["XS", "S", "PADDED", "TUBE", "BAG", "DOC", "M", "L", "XL", "XXL", "COOL", "MEGA"],
    "master": list(SPECS.keys()),
}
LABELS_TIER = {
    "basic": "ELEC FRAGILE FLAMMABLE BATTERY LIQUID VALUABLE HEAVY ORIENT SUN GIFT".split(),
    "advanced": "ELEC FRAGILE FLAMMABLE BATTERY LIQUID VALUABLE HEAVY ORIENT SUN GIFT COLD DRY NOSTACK PRIORITY STATIC FOOD".split(),
    "master": "ELEC FRAGILE FLAMMABLE BATTERY LIQUID VALUABLE HEAVY ORIENT SUN GIFT COLD DRY NOSTACK PRIORITY STATIC FOOD SIGN SECURITY SHOCK INSURE PERISH RETURN IDCHECK HAZMAT".split(),
}
BASE_COUNTS = {"basic": 12, "advanced": 19, "master": 27}

# Buckets (sku lists) per tier. Basic-new items are in all tiers; advanced-new in advanced+master; master-only in master.
BUCKETS = {
    "basic": [
        ["smartwatch", "wireless_mouse", "usb_hub", "game_controller"],
        ["earbuds", "fitness_band", "hair_dryer", "travel_kettle"],
        ["tablet", "art_book", "phone_case", "silk_scarf"],
        ["poster_roll", "calligraphy_scroll", "yoga_mat", "desk_mat_roll"],
        ["speaker", "aroma", "gas", "electric_kettle", "cookware_set", "skincare_mens"],
        ["keyboard", "stove", "vase", "air_fryer", "coffee_machine", "desk_lamp"],
        ["purifier", "rice_cooker", "standing_lamp", "pet_carrier"],
        ["table", "camping_tent", "office_chair", "baby_crib"],
    ],
    "advanced": [
        ["smartwatch", "earbuds_sport", "wireless_mouse", "usb_hub", "game_controller", "travel_kettle"],
        ["earbuds", "ring_light", "fitness_band", "bluetooth_mic", "handheld_fan", "hair_dryer"],
        ["ssd", "tablet", "art_book", "phone_case", "silk_scarf", "jewelry_pouch", "ebook_reader"],
        ["poster_roll", "calligraphy_scroll", "yoga_mat", "desk_mat_roll", "gift_wrap_roll", "trekking_poles"],
        ["jacket", "coffee", "tshirt", "hoodie", "leggings", "linen_set", "phone_lens"],
        ["certificates", "insurance_policy", "tax_invoice", "notarized_deed", "diploma"],
        ["speaker", "aroma", "gas", "skincare", "electric_kettle", "cookware_set", "skincare_mens", "mini_projector", "bread_maker"],
        ["keyboard", "stove", "vase", "air_fryer", "coffee_machine", "desk_lamp", "espresso_grinder", "steam_iron"],
        ["purifier", "rice_cooker", "standing_lamp", "pet_carrier", "robot_vacuum", "dehumidifier"],
        ["seafood", "fresh_berries", "cheese_plate", "sashimi_set", "mooncake_gelato"],
        ["mattress", "electric_bike", "tool_cabinet"],
        ["table", "camping_tent", "office_chair", "baby_crib", "recliner"],
    ],
    "master": [
        ["smartwatch", "earbuds", "earbuds_sport", "wireless_mouse", "usb_hub", "ring_light", "fitness_band"],
        ["game_controller", "bluetooth_mic", "handheld_fan", "hair_dryer", "travel_kettle"],
        ["ssd", "tablet", "art_book", "phone_case", "silk_scarf", "jewelry_pouch", "ebook_reader"],
        ["poster", "poster_roll", "calligraphy_scroll", "yoga_mat", "desk_mat_roll", "gift_wrap_roll", "trekking_poles"],
        ["jacket", "coffee", "tshirt", "hoodie", "leggings", "linen_set", "phone_lens", "designer_hoodie", "vintage_denim"],
        ["documents", "certificates", "insurance_policy", "tax_invoice", "notarized_deed", "diploma"],
        ["speaker", "aroma", "gas", "skincare", "electric_kettle", "cookware_set", "skincare_mens", "mini_projector", "bread_maker"],
        ["keyboard", "stove", "vase", "camera", "air_fryer", "coffee_machine", "desk_lamp", "espresso_grinder", "steam_iron"],
        ["ring", "perfume_set", "gold_bracelet", "pearl_necklace", "luxury_pen", "cashmere_scarf", "tea_set"],
        ["purifier", "rice_cooker", "standing_lamp", "pet_carrier", "robot_vacuum", "dehumidifier"],
        ["seafood", "icecream", "fresh_berries", "cheese_plate", "sashimi_set", "mooncake_gelato", "fresh_oysters", "mango_crate"],
        ["table", "camping_tent", "office_chair", "baby_crib", "recliner"],
        ["server", "mattress", "electric_bike", "tool_cabinet", "gym_equipment", "solid_sofa", "piano_digital"],
        ["figure", "jade_pendant", "diamond_earrings", "gold_ingot", "luxury_watch", "ancient_coin"],
        ["powerstation", "aerosol_paint", "lithium_battery_pack", "resin_solvent", "signal_flare"],
        ["ceramic_vase_set", "violin", "sculpture", "glass_lamp", "science_kit"],
    ],
}

BASE_SKUS = [
    "earbuds", "smartwatch", "speaker", "aroma", "gas", "keyboard", "stove", "vase", "purifier", "table",
    "jacket", "skincare", "seafood", "mattress", "documents", "camera", "server", "poster",
    "tablet", "poster_roll", "coffee", "ssd", "certificates", "icecream", "ring", "figure", "powerstation",
]
# Existing base items' min tier (for validation): basic-origin 12, advanced-only 7, master-only 8.
BASE_MIN_TIER = {}
for s in ["smartwatch", "earbuds", "tablet", "poster_roll", "speaker", "aroma", "gas", "keyboard", "stove", "vase", "purifier", "table"]:
    BASE_MIN_TIER[s] = "basic"
for s in ["ssd", "jacket", "coffee", "certificates", "skincare", "seafood", "mattress"]:
    BASE_MIN_TIER[s] = "advanced"
for s in ["poster", "documents", "camera", "server", "icecream", "ring", "figure", "powerstation"]:
    BASE_MIN_TIER[s] = "master"
assert set(BASE_MIN_TIER) == set(BASE_SKUS)


def recommend(dims, weight, tier, pack_code):
    pool = TIERS[tier]
    if pack_code:
        if pack_code in pool:
            return pack_code
    s = sorted(dims)
    for code in pool:
        box_dims, limit, handling = SPECS[code]
        if handling:
            continue
        b = sorted(box_dims)
        if s[0] + 1 <= b[0] and s[1] + 1 <= b[1] and s[2] + 1 <= b[2] and weight <= limit:
            return code
    standard = [c for c in pool if not SPECS[c][2]]
    return standard[-1] if standard else pool[-1]


def parse():
    items = []
    for line in RAW.strip().splitlines():
        parts = line.strip().split("|")
        assert len(parts) == 12, f"bad columns ({len(parts)}): {line}"
        tier, spec, pack, sku, zh, en, dims, kg, qty, kind, labels, blurb = parts
        dims = [int(x) for x in dims.split(",")]
        items.append({
            "tier": tier, "targetSpec": spec, "packCode": pack, "sku": sku, "name": zh, "nameEn": en,
            "image": f"/pack-sort/images/products/{sku}.jpg", "dims": dims, "weightKg": float(kg),
            "qty": int(qty), "numericKind": kind, "labels": [x for x in labels.split(",") if x], "blurb": blurb,
        })
    return items


def cs(s):
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def cs_array(xs):
    return "new[] { " + ", ".join(cs(x) for x in xs) + " }"


def main():
    items = parse()
    errors = []
    seen = set()
    for it in items:
        sku = it["sku"]
        if sku in seen or sku in BASE_SKUS:
            errors.append(f"duplicate sku {sku}")
        seen.add(sku)
        if not re.fullmatch(r"[a-z][a-z0-9_]*", sku):
            errors.append(f"bad sku format {sku}")
        if it["tier"] not in TIERS:
            errors.append(f"{sku}: bad tier {it['tier']}")
            continue
        allowed_labels = LABELS_TIER[it["tier"]]
        for lb in it["labels"]:
            if lb not in allowed_labels:
                errors.append(f"{sku}: label {lb} not available in min tier {it['tier']}")
        if not (1 <= len(it["labels"]) <= 5):
            errors.append(f"{sku}: label count {len(it['labels'])}")
        if it["numericKind"] not in ("qty_box", "qty_serial", "qty_confirm", "none"):
            errors.append(f"{sku}: bad numericKind")
        if not (1 <= it["qty"] <= 4):
            errors.append(f"{sku}: qty {it['qty']}")
        # Target spec must be valid and match Recommend at every tier where the item is available.
        for tier in ("basic", "advanced", "master"):
            min_idx = ["basic", "advanced", "master"].index(it["tier"])
            if ["basic", "advanced", "master"].index(tier) < min_idx:
                continue
            if it["targetSpec"] not in TIERS[tier]:
                errors.append(f"{sku}: target {it['targetSpec']} not in tier {tier}")
                continue
            got = recommend(it["dims"], it["weightKg"], tier, it["packCode"])
            if got != it["targetSpec"]:
                errors.append(f"{sku}: tier {tier} recommend -> {got}, expected {it['targetSpec']} (dims={it['dims']} kg={it['weightKg']} pack={it['packCode']!r})")
            # dims sanity: for standard boxes, target must fit incl. buffer; always non-zero
            if it["packCode"]:
                b = sorted(SPECS[it["packCode"]][0]); d = sorted(it["dims"])
                if any(d[i] > b[i] for i in range(3)) or it["weightKg"] > SPECS[it["packCode"]][1]:
                    errors.append(f"{sku}: dims/weight exceed pack {it['packCode']}: {d} vs {b}, {it['weightKg']}")
            else:
                b = sorted(SPECS[it["targetSpec"]][0]); d = sorted(it["dims"])
                if any(d[i] + 1 > b[i] for i in range(3)) or it["weightKg"] > SPECS[it["targetSpec"]][1]:
                    errors.append(f"{sku}: dims/weight do not fit {it['targetSpec']}: {d}+1 vs {b}, {it['weightKg']}")

    if len(items) != 81:
        errors.append(f"expected 81 new items, got {len(items)}")
    all_items = {**{s: None for s in BASE_SKUS}, **{it["sku"]: it for it in items}}
    tier_pools = {}
    for tier in ("basic", "advanced", "master"):
        min_rank = ["basic", "advanced", "master"].index(tier)
        pool = []
        for s in BASE_SKUS:
            if ["basic", "advanced", "master"].index(BASE_MIN_TIER[s]) <= min_rank:
                pool.append(s)
        for it in items:
            if ["basic", "advanced", "master"].index(it["tier"]) <= min_rank:
                pool.append(it["sku"])
        tier_pools[tier] = pool
        buckets = BUCKETS[tier]
        flat = [s for b in buckets for s in b]
        if len(flat) != len(set(flat)):
            errors.append(f"{tier}: duplicate sku across buckets")
        if set(flat) != set(pool):
            errors.append(f"{tier}: buckets != pool; missing={sorted(set(pool)-set(flat))}, extra={sorted(set(flat)-set(pool))}")
        if not buckets or any(len(b) == 0 for b in buckets):
            errors.append(f"{tier}: empty bucket")
        for b in buckets:
            for sku in b:
                it = all_items.get(sku)
                if it is not None:
                    # every bucket member's recommendation valid in tier
                    got = recommend(it["dims"], it["weightKg"], tier, it["packCode"])
                    if got not in TIERS[tier]:
                        errors.append(f"{tier}/{sku}: invalid rec {got}")
        print(f"{tier}: pool={len(pool)} buckets={len(buckets)} bucket_sizes={[len(b) for b in buckets]}")
    print(f"new={len(items)} total={len(BASE_SKUS)+len(items)}")
    if errors:
        print("VALIDATION ERRORS:")
        for e in errors:
            print("  -", e)
        sys.exit(1)
    print("catalog validation OK")

    OUT_JSON.write_text(json.dumps({"total": len(BASE_SKUS) + len(items), "new": items}, ensure_ascii=False, indent=1), encoding="utf-8")

    # Art tasks split into 4 agent batches (21/20/20/20, interleaved for category mix).
    batches = [[], [], [], []]
    for i, it in enumerate(items):
        batches[i % 4].append({"sku": it["sku"], "name": it["name"], "nameEn": it["nameEn"], "blurb": it["blurb"], "tier": it["tier"]})
    OUT_ART.write_text(json.dumps({k: batches[i] for i, k in enumerate(["a", "b", "c", "d"])}, ensure_ascii=False, indent=1), encoding="utf-8")

    # ---- generate PackSortCatalog.R4.cs ----
    out = []
    out.append("// <auto-generated> Round 4 catalog partial — generated by scripts/pack-sort/gen_round4_catalog.py.")
    out.append("// Do not hand-edit; edit round4_goods.tsv inside the generator and re-run. </auto-generated>")
    out.append("using System;")
    out.append("using System.Collections.Generic;")
    out.append("using System.Linq;")
    out.append("")
    out.append("namespace MyPersonalWebsite.PackSort.Models;")
    out.append("")
    out.append("public static partial class PackSortCatalog")
    out.append("{")
    out.append("    /// <summary>Round 4 new goods (81) — total catalog becomes BaseItems(27) + R4Items(81) = 108.</summary>")
    out.append("    public static readonly IReadOnlyList<PackSortItemDef> R4Items = new[]")
    out.append("    {")
    for it in items:
        labels = ", ".join(cs(x) for x in it["labels"])
        dims = ", ".join(str(x) for x in it["dims"])
        pack = f", {cs(it['packCode'])}" if it["packCode"] else ""
        out.append(f"        new PackSortItemDef({cs(it['sku'])}, {cs(it['name'])}, {cs(it['nameEn'])}, {cs(it['image'])}, new[] {{ {dims} }}, {it['weightKg']:.2f}, {it['qty']}, {cs(it['numericKind'])}, new[] {{ {labels} }}, {cs(it['blurb'])}{pack}),")
    out.append("    };")
    out.append("")
    out.append("    private static IReadOnlyList<PackSortItemDef>? _allItems;")
    out.append("    /// <summary>Full goods catalog: 27 base goods + 81 round-4 goods = 108.</summary>")
    out.append("    public static IReadOnlyList<PackSortItemDef> Items => _allItems ??= BaseItems.Concat(R4Items).ToArray();")
    out.append("")
    out.append("    private static string[] FlattenBuckets(params string[][] buckets) => buckets.SelectMany(b => b).ToArray();")
    out.append("")
    out.append("    public static readonly IReadOnlyList<PackSortDifficultyDef> Difficulties = new[]")
    out.append("    {")
    # basic
    def emit_diff(code, name, en, tagline, desc, tone, offset, rec, mult, conf, extra, specs, labels, buckets):
        out.append("        new PackSortDifficultyDef(")
        out.append(f"            {cs(code)}, {cs(name)}, {cs(en)}, {cs(tagline)},")
        out.append(f"            {cs(desc)},")
        out.append(f"            {cs(tone)}, {offset}, {'true' if rec else 'false'}, {mult:.2f}m, {conf}, {extra},")
        out.append("            " + cs_array(specs) + ",")
        out.append("            " + cs_array(labels) + ",")
        out.append("            FlattenBuckets(")
        out.append("                " + ", ".join(cs_array(b) for b in buckets) + "),")
        out.append("            new[]")
        out.append("            {")
        for b in buckets:
            out.append("                " + cs_array(b) + ",")
        out.append("            }),")
    emit_diff("basic", "基础班", "FOUNDATION", "入门带教 · 系统推荐箱型",
              "系统会标出推荐箱型与理由；36 件精选货品、8 种箱型与 10 类标签，先把接单、判箱、贴标、数字确认的完整链路走顺，并迎接第一波 AI 突发事件。",
              "mint", 0, True, 1.00, 2, 0, TIERS["basic"], LABELS_TIER["basic"], BUCKETS["basic"])
    emit_diff("advanced", "进阶班", "ADVANCED", "自主判箱 · 更多物料",
              "推荐箱型下线，需要自己按尺寸、限重与专用包装判箱；73 件货品、12 种箱型、16 类标签与更多数字项，并触发 4 次 AI 突发事件。",
              "amber", 2, False, 1.25, 2, 1, TIERS["advanced"], LABELS_TIER["advanced"], BUCKETS["advanced"])
    emit_diff("master", "大师班", "MASTER", "盲判多码 · 突发连环",
              "在自主判箱之上再加加固木箱、危品专用箱、礼品礼盒与贵重品保险箱；108 件全量货品、16 种箱型、24 类标签、最多四项数字与三位确认码，一局十单、5 次 AI 突发事件。",
              "violet", 4, False, 1.50, 3, 2, TIERS["master"], LABELS_TIER["master"], BUCKETS["master"])
    out.append("    };")
    out.append("}")
    R4_CS.write_text("\n".join(out) + "\n", encoding="utf-8")
    print("wrote", R4_CS.relative_to(ROOT))

    # ---- patch PackSortModels.cs (idempotent) ----
    src = MODELS.read_text(encoding="utf-8")
    orig = src
    src = src.replace("public static class PackSortCatalog", "public static partial class PackSortCatalog", 1)
    src = src.replace("public static readonly IReadOnlyList<PackSortItemDef> Items = new[]", "internal static readonly PackSortItemDef[] BaseItems = new[]", 1)
    start_marker = "    public static readonly IReadOnlyList<PackSortDifficultyDef> Difficulties = new[]"
    end_marker = "    public static bool IsKnownDifficulty"
    a = src.find(start_marker)
    b = src.find(end_marker)
    if a != -1 and b != -1 and b > a:
        src = src[:a] + src[b:]
    elif a != -1 or "Difficulties = new[]" in src:
        raise SystemExit("could not cleanly locate old Difficulties block")
    # remove a stale R4 marker block from earlier runs if present (none expected)
    if src != orig:
        MODELS.write_text(src, encoding="utf-8")
        print("patched", MODELS.relative_to(ROOT))
    else:
        print("Models.cs already patched")


if __name__ == "__main__":
    main()
