using System;
using System.IO;
using System.IO.Compression;
using System.Text;

namespace MyPersonalWebsite.Services
{
    /// <summary>
    /// 无外部依赖的 Code 128-B 一维条码 PNG 生成器（纯黑白、带静区，可直接打印或扫码）。
    /// </summary>
    public class Code128BarcodeService
    {
        // Code 128 标准符号表：0-102 为数据，103-105 为起始符，106 为终止符。
        // 每个数字表示一段连续黑/白模块的宽度，从黑条开始交替。
        private static readonly string[] Patterns =
        {
            "212222","222122","222221","121223","121322","131222","122213","122312","132212","221213",
            "221312","231212","112232","122132","122231","113222","123122","123221","223211","221132",
            "221231","213212","223112","312131","311222","321122","321221","312212","322112","322211",
            "212123","212321","232121","111323","131123","131321","112313","132113","132311","211313",
            "231113","231311","112133","112331","132131","113123","113321","133121","313121","211331",
            "231131","213113","213311","213131","311123","311321","331121","312113","312311","332111",
            "314111","221411","431111","111224","111422","121124","121421","141122","141221","112214",
            "112412","122114","122411","142112","142211","241211","221114","413111","241112","134111",
            "111242","121142","121241","114212","124112","124211","411212","421112","421211","212141",
            "214121","412121","111143","111341","131141","114113","114311","411113","411311","113141",
            "114131","311141","411131","211412","211214","211232","2331112"
        };

        private static readonly uint[] CrcTable = BuildCrcTable();

        public byte[] GeneratePng(string text, int moduleWidth = 2, int height = 180, int quietModules = 10)
        {
            if (string.IsNullOrEmpty(text)) throw new ArgumentException("条码内容不能为空", nameof(text));
            if (moduleWidth < 1 || moduleWidth > 6) throw new ArgumentOutOfRangeException(nameof(moduleWidth));
            if (height < 40 || height > 600) throw new ArgumentOutOfRangeException(nameof(height));
            if (quietModules < 4) throw new ArgumentOutOfRangeException(nameof(quietModules));

            var codes = new System.Collections.Generic.List<int> { 104 }; // Start B
            var checksum = 104;
            for (var i = 0; i < text.Length; i++)
            {
                var ch = text[i];
                if (ch < 32 || ch > 126)
                    throw new ArgumentException("Code 128-B 仅支持 ASCII 32-126 字符", nameof(text));
                var value = ch - 32;
                codes.Add(value);
                checksum += value * (i + 1);
            }
            codes.Add(checksum % 103);
            codes.Add(106); // Stop

            var patterns = new string[codes.Count];
            var totalModules = quietModules * 2;
            for (var i = 0; i < codes.Count; i++)
            {
                patterns[i] = Patterns[codes[i]];
                // 每个符号是 6 段（终止符为 7 段/13 模块）的条空宽度序列，
                // 宽度应对各段模块数求和，不能直接取字符串字符数。
                foreach (var ch in patterns[i]) totalModules += ch - '0';
            }

            var width = totalModules * moduleWidth;
            var row = new byte[width + 1]; // 首位是 PNG 行滤镜字节 0
            Array.Fill(row, (byte)255, 1, width);
            // row[0] 是 PNG 行滤镜字节，实际像素从 row[1] 开始；起始坐标必须加上这 1 个偏移。
            var x = 1 + quietModules * moduleWidth;
            foreach (var pattern in patterns)
            {
                for (var i = 0; i < pattern.Length; i++)
                {
                    var run = (pattern[i] - '0') * moduleWidth;
                    if (i % 2 == 0)
                        Array.Fill(row, (byte)0, x, run);
                    x += run;
                }
            }

            using var idat = new MemoryStream();
            using (var zlib = new ZLibStream(idat, CompressionLevel.Optimal, leaveOpen: true))
            {
                for (var y = 0; y < height; y++) zlib.Write(row, 0, row.Length);
            }

            using var png = new MemoryStream();
            png.Write(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 });

            using (var ihdr = new MemoryStream())
            using (var bw = new BinaryWriter(ihdr, Encoding.ASCII, leaveOpen: true))
            {
                WriteBigEndian(bw, (uint)width);
                WriteBigEndian(bw, (uint)height);
                bw.Write((byte)8); // bit depth
                bw.Write((byte)0); // grayscale
                bw.Write((byte)0);
                bw.Write((byte)0);
                bw.Write((byte)0);
                WriteChunk(png, "IHDR", ihdr.ToArray());
            }
            WriteChunk(png, "IDAT", idat.ToArray());
            WriteChunk(png, "IEND", Array.Empty<byte>());
            return png.ToArray();
        }

        private static void WriteChunk(Stream output, string type, byte[] data)
        {
            var typeBytes = Encoding.ASCII.GetBytes(type);
            Span<byte> length = stackalloc byte[4];
            length[0] = (byte)(data.Length >> 24);
            length[1] = (byte)(data.Length >> 16);
            length[2] = (byte)(data.Length >> 8);
            length[3] = (byte)data.Length;
            output.Write(length);
            output.Write(typeBytes);
            output.Write(data);

            var crc = 0xFFFFFFFFu;
            foreach (var b in typeBytes) crc = CrcTable[(crc ^ b) & 0xFF] ^ (crc >> 8);
            foreach (var b in data) crc = CrcTable[(crc ^ b) & 0xFF] ^ (crc >> 8);
            crc ^= 0xFFFFFFFFu;
            Span<byte> crcBytes = stackalloc byte[4];
            crcBytes[0] = (byte)(crc >> 24);
            crcBytes[1] = (byte)(crc >> 16);
            crcBytes[2] = (byte)(crc >> 8);
            crcBytes[3] = (byte)crc;
            output.Write(crcBytes);
        }

        private static void WriteBigEndian(BinaryWriter writer, uint value)
        {
            writer.Write((byte)(value >> 24));
            writer.Write((byte)(value >> 16));
            writer.Write((byte)(value >> 8));
            writer.Write((byte)value);
        }

        private static uint[] BuildCrcTable()
        {
            var table = new uint[256];
            for (uint n = 0; n < table.Length; n++)
            {
                var c = n;
                for (var k = 0; k < 8; k++)
                    c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
                table[n] = c;
            }
            return table;
        }
    }
}
