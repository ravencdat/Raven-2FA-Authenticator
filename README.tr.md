# Raven 2FA Authenticator

**[English](README.md)** · **[Uygulamayı aç](https://ravencdat.github.io/Raven-2FA-Authenticator/)**

Tarayıcıda çalışan, açık kaynaklı ve çevrimdışı bir iki adımlı doğrulama (TOTP) uygulaması. Hem bilgisayarda hem telefonda kullanılabilir.
Ürettiği kodlar Google Authenticator'ınkiyle aynıdır. Anahtarların ana şifrenle şifrelenir ve hiçbir veri cihazından çıkmaz.

<p>
  <img src="docs/phone-list.png" alt="Telefonda hesap listesi" width="260">
  <img src="docs/phone-add.png" alt="Discord hesabı ekleme" width="260">
</p>
<img src="docs/desktop.png" alt="Bilgisayar görünümü" width="720">

## Özellikler

- **Uygulamayı adıyla bul.** "disc" yazıp Discord'u seçersin, uygulama seni Discord'un kendi 2FA kurulum rehberine yönlendirir. Site listesi uygulamanın içinde olduğu için arama internetsiz çalışır.
- **QR kod okuma:** Kamerayla ya da ekran görüntüsünden okuyabilirsin. Gizli anahtarı veya `otpauth://` bağlantısını yapıştırmak da mümkün.
- **Google Authenticator'dan aktarma** ("Hesapları dışa aktar" QR kodu ile).
- **Şifreli kasa:** AES-256-GCM. Anahtar, ana şifrenden PBKDF2-SHA256 ile (600.000 tur) türetilir.
- **Şifreli yedek** indirme ve geri yükleme. İçe aktarma mevcut hesapları silmez, sadece eksikleri ekler.
- TOTP (SHA-1/256/512, 6–8 hane, istenen süre), HOTP ve **Steam Guard** kodları.
- Son 5 saniyede bir sonraki kodu önizleme, dokununca kopyalama, hesap arama.
- Hareketsizlikte **otomatik kilit**, açık/koyu tema, Türkçe ve İngilizce.
- **Kurulabilir (PWA):** Ana ekrana ya da masaüstüne ekleyip internetsiz kullanabilirsin.
- Hesap açma, sunucu, takip kodu ve harici bağımlılık yok.

## Kullanım

- **Windows:** [Releases](https://github.com/ravencdat/Raven-2FA-Authenticator/releases) sayfasından `Raven-2FA-Authenticator-…-setup.exe` (kurulumlu) ya da `Raven-2FA-Authenticator-…-portable.exe` (kurulumsuz) dosyasını indir.
- **Android:** [Releases](https://github.com/ravencdat/Raven-2FA-Authenticator/releases) sayfasından `Raven-2FA-Authenticator-….apk` dosyasını indirip aç. Android, bu kaynaktan uygulama yüklemeye izin vermeni isteyecek.
- **İnternetten:** [Uygulamayı aç](https://ravencdat.github.io/Raven-2FA-Authenticator/). Chrome veya Edge'de adres çubuğundaki "Uygulamayı yükle" ile kurabilirsin. Telefonda "Ana ekrana ekle"yi kullan.
- **İnternetsiz:** Repoyu indirip `index.html`'i aç. Kamera dışında her şey çalışır, çünkü tarayıcılar kamerayı sadece `https` üzerinden açar. Kamera yerine anahtarı yapıştırabilirsin.

> **Önemli:** Herhangi bir sitede 2FA'yı açarken o sitenin verdiği **yedek kodları** mutlaka kaydet. Hesap ekledikten sonra Ayarlar'dan şifreli yedek de indir. Hesapların bu tarayıcının deposunda durur. Site verilerini silersen hesaplar da silinir.

## Kendi kopyanı yayınla (GitHub Pages)

1. Bu klasörü bir GitHub reposuna yükle (örneğin `Raven-2FA-Authenticator`).
2. Repoda **Settings → Pages** bölümüne gir ve **Source** seçeneğini **GitHub Actions** yap.
3. Hazır workflow (`.github/workflows/pages.yml`) testleri çalıştırır, 2FA Directory'deki tam site listesini ekler, QR kütüphanesini indirir ve yayınlar. Uygulaman `https://<kullanıcı-adı>.github.io/<repo>/` adresinde açılır.

## Windows ve Android uygulamalarını derleme

`.github/workflows/build-apps.yml` iki uygulamayı da GitHub'ın sunucularında derler. Android Studio ya da Windows araçları kurmanıza gerek yok:

- **Elle:** Actions sekmesi → **Build Windows and Android apps** → **Run workflow**. Bitince dosyaları o çalışmanın **Artifacts** bölümünden indir.
- **Sürüm olarak:** `v1.0.0` gibi bir etiket gönder (`git tag v1.0.0 && git push --tags`). `.exe` ve `.apk` yeni bir GitHub Release'e eklenir.

Windows uygulaması [Electron](https://www.electronjs.org/), Android uygulaması [Capacitor](https://capacitorjs.com/) kullanır. İkisi de aynı web uygulamasını gösterir.
Dosyalar dijital olarak imzalı değil: Windows SmartScreen "Windows bilgisayarınızı korudu" diyebilir (**Ek bilgi → Yine de çalıştır**). APK ise hata ayıklama (debug) anahtarıyla imzalıdır.

## Güvenlik

- Anahtarlar sadece senin cihazında, şifreli olarak saklanır. Ana şifre hiçbir yere kaydedilmez.
- Uygulama internete bağlanmaz. Tek istisna, Ayarlar'daki **Listeyi güncelle** butonudur ve onu sen çalıştırırsın. Sıkı bir Content Security Policy diğer tüm bağlantıları engeller.
- Tarayıcıda çalışan bir uygulama, çalıştığı cihaz ve tarayıcı kadar güvenlidir. Bilgisayardaki bir virüs ya da kötü niyetli bir tarayıcı eklentisi ekrandaki kodları okuyabilir. Çok önemli hesaplar için ek olarak donanım anahtarı kullanmayı düşün.
- Bu bir hobi projesidir ve profesyonel bir güvenlik denetiminden geçmemiştir.

## Geliştirme

Derleme adımı yok. Klasörü bir sunucuyla açman yeterli:

```bash
python -m http.server 8000      # sonra http://localhost:8000 adresini aç
node tests/otp.test.mjs         # RFC 6238 / RFC 4226 test değerlerini çalıştır
node scripts/update-sites.mjs   # tam site listesini güncelle
node scripts/make-icons.mjs     # PNG uygulama ikonlarını yeniden çiz
```

## Teşekkürler

- Site listesi: [2FA Directory](https://2fa.directory) (2factorauth, MIT lisansı).
- Yedek QR okuyucu: [jsQR](https://github.com/cozmo/jsQR) (Cosmo Wolfe, Apache-2.0). Yayın sırasında otomatik indirilir.

## Lisans

[MIT](LICENSE) © 2026 Raven ([@ravencdat](https://github.com/ravencdat))
