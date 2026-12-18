import { Request, Response } from "express";
import {
  IconfirmEmailDto,
  IForegetPassordDto,
  IloginDto,
  ILogoutDto,
  IresetPassordDto,
  IsignUpDto,
  ISocialLoginDto,
} from "./auth.dto";
import { userModel, HUserDocument } from "../../DB/Models/User.Model";
import {
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from "../../Utils/Response/Error.Response";
import { generateOtp } from "../../Utils/generateOtp";
import { compareHash, generateHash } from "../../Utils/Security/hash";
import { emailEvents } from "../../Utils/events/email.events";
import {
  createLoginCreadential,
  getSignature,
  ITokenPayload,
  verifyToken,
} from "../../Utils/Security/token";
import { OAuth2Client } from "google-auth-library";
import { BadRequestException } from "../../Utils/Response/Error.Response";
import {
  ProviderEnum,
  RoleEnum,
  signatureEnum,
} from "../../Utils/Enums/User.Enum";
import { env } from "../../config/config.service";
import { revokeTokenKey, set } from "../../DB/Models/redis.repository";
import { successResponses } from "../../Utils/Response/success.Response";

const googleClient = new OAuth2Client();
export class AuthService {
  constructor() {}

  signUp = async (req: Request, res: Response): Promise<Response> => {
    const { userName, email, password }: IsignUpDto = req.body;

    const checkUserExists = await userModel.findOne({ email }).select("email");

    if (checkUserExists) throw new ConflictException("user Already Exists");
    const otp = generateOtp();
    const [user] = await userModel.create([
      {
        userName,
        email,
        password: await generateHash(password),
        confirmEmailOTP: await generateHash(otp),
        confirmEmailOTPExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        confirmEmailOTPAttempts: 0,
      },
    ]);
    emailEvents.emit("confirmEmail", { to: email, userName, otp });
    return successResponses({
      res,
      message: "User created successfully",
      statusCode: 201,
      data: user,
    });
  };

  confirmEmail = async (req: Request, res: Response): Promise<Response> => {
    const { email, otp }: IconfirmEmailDto = req.body;
    const user = await userModel.findOne({
      email,
      confirmEmailOTP: { $exists: true },
      confirmedAt: { $exists: false },
    });

    if (!user || !user.confirmEmailOTP)
      throw new NotFoundException("Invalid email or otp");
    if (
      user.confirmEmailOTPExpiresAt &&
      user.confirmEmailOTPExpiresAt.getTime() < Date.now()
    )
      throw new BadRequestException("OTP expired, request a new one");
    if ((user.confirmEmailOTPAttempts ?? 0) >= 5)
      throw new BadRequestException("Too many OTP attempts, request a new one");
    if (!(await compareHash(otp, user.confirmEmailOTP))) {
      await userModel.updateOne(
        { email },
        { $inc: { confirmEmailOTPAttempts: 1 } },
      );
      throw new BadRequestException("Invalid otp");
    }

    await userModel.updateOne(
      { email },
      {
        confirmedAt: new Date(),
        $unset: { confirmEmailOTP: true, confirmEmailOTPExpiresAt: true, confirmEmailOTPAttempts: true },
        $inc: { __v: 1 },
      },
    );

    return successResponses({
      res,
      message: "Email confirmed successfully",
      statusCode: 200,
    });
  };

  login = async (req: Request, res: Response): Promise<Response> => {
    const { email, password }: IloginDto = req.body;
    const user = await userModel.findOne({
      email,
      provider: ProviderEnum.SYSTEM,
      confirmedAt: { $exists: true },
    });
    if (!user || !(await compareHash(password, user.password as string)))
      throw new NotFoundException(
        "Invalid email or password or user not confirmed",
      );

    const credentials = createLoginCreadential(user as HUserDocument);
    return res.status(200).json({ message: "Login successful", credentials });
  };

  forgetPassword = async (req: Request, res: Response): Promise<Response> => {
    const { email }: IForegetPassordDto = req.body;
    const user = await userModel.findOne({
      email,
      provider: ProviderEnum.SYSTEM,
      confirmedAt: { $exists: true },
    });
    // generic response either way: never reveal whether the email is registered
    if (!user)
      return res
        .status(200)
        .json({ message: "If this email is registered, an OTP was sent" });

    const otp = generateOtp();
    await userModel.updateOne(
      { email },
      {
        forgetPasswordOTP: await generateHash(otp),
        forgetPasswordOTPAttempts: 0,
        resetPasswordOTPExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        $inc: { __v: 1 },
      },
    );

    emailEvents.emit("forgetPassword", {
      to: email,
      userName: user.userName,
      otp,
    });
    return res.status(200).json({ message: "If this email is registered, an OTP was sent" });
  };

  resetPassword = async (req: Request, res: Response): Promise<Response> => {
    const { email, otp, password }: IresetPassordDto = req.body;

    const user = await userModel.findOne({
      email,
      confirmedAt: { $exists: true },
      forgetPasswordOTP: { $exists: true },
      resetPasswordOTPExpiresAt: { $gt: new Date() },
    });
    if (!user || !user.forgetPasswordOTP)
      throw new NotFoundException("Invalid email or otp");

    if ((user.forgetPasswordOTPAttempts ?? 0) >= 5)
      throw new BadRequestException("Too many OTP attempts, request a new one");
    if (!(await compareHash(otp, user.forgetPasswordOTP))) {
      await userModel.updateOne(
        { email },
        { $inc: { forgetPasswordOTPAttempts: 1 } },
      );
      throw new BadRequestException("Invalid otp");
    }

    await userModel.updateOne(
      { email },
      {
        password: await generateHash(password),
        changeCredentialsTime: new Date(),
        $unset: { forgetPasswordOTP: true, forgetPasswordOTPAttempts: true, resetPasswordOTPExpiresAt: true },
        $inc: { __v: 1 },
      },
    );

    return res.status(200).json({ message: "Password reset successfully" });
  };
  socialLogin = async (req: Request, res: Response): Promise<Response> => {
    const { idToken }: ISocialLoginDto = req.body;

    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: env.CLIENT_ID,
    });
    const payload = ticket.getPayload();

    if (!payload?.email || !payload.email_verified)
      throw new BadRequestException("Google account email is not verified");

    const user = await userModel.findOne({ email: payload.email });

    if (user) {
      if (user.provider !== ProviderEnum.GOOGLE)
        throw new ConflictException(
          "Email already exists with another provider",
        );

      const credentials = createLoginCreadential(user as HUserDocument);
      return res.status(200).json({ message: "Login successful", credentials });
    }

    const [newUser] = await userModel.create([
      {
        userName: payload.name ?? payload.email.split("@")[0]!,
        email: payload.email,
        provider: ProviderEnum.GOOGLE,
        confirmedAt: new Date(),
      },
    ]);

    const credentials = createLoginCreadential(newUser as HUserDocument);
    return res
      .status(201)
      .json({ message: "Account created successfully", credentials });
  };

  logout = async (req: Request, res: Response): Promise<Response> => {
    const decoded = req.decoded;
    if (!decoded) throw new BadRequestException("Token not found in request");
    const { _id, jti, exp }: ITokenPayload = decoded;
    const { refreshToken }: ILogoutDto = (req.body ?? {}) as ILogoutDto;

    const ttl = exp - Math.floor(Date.now() / 1000);

    if (ttl > 0) {
      const result = await set({
        Key: revokeTokenKey({ userId: _id, jti }),
        Value: jti,
        ttl,
      });

      if (result === undefined || result === null) {
        throw new Error("Failed to revoke token");
      }
    }

    // the access token is dead now, but the refresh token could still mint a new
    // one, so revoke it too when the client sends it with the request.
    // If the client sends nothing, fall back to invalidating every token issued
    // before now (logs out all devices) rather than leaving the refresh alive.
    if (!refreshToken) {
      await userModel.updateOne(
        { _id: req.user!._id },
        { changeCredentialsTime: new Date(), $inc: { __v: 1 } },
      );
    }
    if (refreshToken) {
      const signature = getSignature({
        signatureLevel:
          req.user?.role === RoleEnum.ADMIN
            ? signatureEnum.ADMIN
            : signatureEnum.USER,
      });

      let refreshDecoded: ITokenPayload;
      try {
        refreshDecoded = verifyToken({
          token: refreshToken,
          secretKey: signature.refreshSignature,
        });
      } catch {
        throw new BadRequestException("Invalid refresh token");
      }

      if (refreshDecoded._id !== req.user!._id.toString())
        throw new BadRequestException("Refresh token does not belong to you");

      const refreshTtl = refreshDecoded.exp - Math.floor(Date.now() / 1000);
      if (refreshTtl > 0) {
        await set({
          Key: revokeTokenKey({
            userId: refreshDecoded._id,
            jti: refreshDecoded.jti,
          }),
          Value: refreshDecoded.jti,
          ttl: refreshTtl,
        });
      }
    }

    return successResponses({
      res,
      message: "Logout Successfully",
      statusCode: 200,
    });
  };

  refreshToken = async (req: Request, res: Response): Promise<Response> => {
    // authentication({ tokenType: REFRESH }) already verified the signature with
    // the refresh secret, checked the revoke list in Redis, loaded the user and
    // compared changeCredentialsTime with iat
    const { user, decoded } = req;
    if (!user || !decoded)
      throw new UnauthorizedException("Invalid refresh token");

    // rotation: burn the refresh token that was just used, so a leaked copy
    // cannot be replayed after the real client has refreshed once
    const ttl = decoded.exp - Math.floor(Date.now() / 1000);
    if (ttl > 0) {
      await set({
        Key: revokeTokenKey({ userId: decoded._id, jti: decoded.jti }),
        Value: decoded.jti,
        ttl,
      });
    }

    const credentials = createLoginCreadential(user);

    return successResponses({
      res,
      message: "Token refreshed successfully",
      statusCode: 200,
      data: { credentials },
    });
  };
}

export default new AuthService();
