2026-12-28 · 全栈线（F4）· 结论：ES256、RS256 的校验用 blood-jwt 接官方的 `jwt` 和 `tls`，RFC 7515 的数据通过；密码学没有审计，上线前还要过 F5。

# 登录用的代码，取自别处

## `jose`

`https://github.com/jamesward/blood-jwt`，提交 `9e184c78558f4aae3a2557bea97babc300c7ca32`，MIT，见 `jose/LICENSE`。

取了 `alg.blood`、`key.blood`、`jws.blood`、`vectors.blood`、`jose_tests.blood`，逐行读过，一个字没改。

没有取的：

- `jwks.blood` 和它的测试：到网上取公钥、缓存、换钥匙。它要 `http` 和网络权限，等做第三方登录（F13）时再定。`parse_jwks` 在 `key.blood` 里，已经有。
- `interop_tests.blood`：要 Docker。`readme_tests.blood`：重复。

我们加的：

- `package.blood`：只依赖 `jwt`、`tls`。`.Fs` 是 `tls` 声明的，这里不读文件。
- `confusion_tests.blood`：RFC 7515 附录 A.2（RS256）、A.3（ES256）的令牌只用公钥校验；签名每个字节、载荷每个字节各改一位；长度不对；算法不符；`none` 的各种写法；用公钥当 HMAC 密钥。

谁做什么：令牌的格式、头和声明由官方 `jwt` 查；椭圆曲线和 RSA 是官方 `tls` 的 `ecdsa_verify`、`rsa_pkcs1_verify`；这里只选密钥、对算法，把 JWS 的签名格式换成 DER。

用的时候留意：

- `Policy` 的 `algs` 只写真要收的。同一把密钥集里不要混放 HMAC 的密钥。
- ECDSA 的签名可以被别人改成另一个也有效的（`s` 换成 `n - s`），这是算法本身的性质。防重放用 `jti`，不要用令牌的文字。
- RSA 只收 2048 到 4096 位。RS256 只能校验，不能签。
