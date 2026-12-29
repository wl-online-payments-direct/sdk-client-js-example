/*
 * Do not remove or alter the notices in this preamble.
 *
 * This software is owned by Worldline and may not be be altered, copied, reproduced, republished, uploaded, posted, transmitted or distributed in any way, without the prior written consent of Worldline.
 *
 * Copyright © 2026 Worldline and/or its affiliates.
 *
 * All rights reserved. License grant and user rights and obligations according to the applicable license agreement.
 *
 * Please contact Worldline for questions regarding license and user rights.
 */
import {
  type GooglePayAddress,
  type GooglePayInstance,
  type GooglePayPaymentResult,
  init,
  type OnlinePaymentSdk,
  type PaymentContextWithAmount,
  type PaymentProduct,
  PaymentRequest,
  type SdkError,
} from 'onlinepayments-sdk-client-js';
import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import StorageService from '@shared/services/StorageService';
import NumberFormatter from '@shared/utilities/NumberFormatter';
import EncryptionService from '@shared/services/EncryptionService';
import PaymentProductService from '@shared/services/PaymentProductService';
import GooglePayUtility, { GOOGLE_PAY_CONTAINER_ID } from '@shared/utilities/GooglePayUtility';
import { LogoComponent } from '../../components/logo/logo';
import { LoaderService } from '../../services/loader-service';

@Component({
  selector: 'google-pay-page',
  standalone: true,
  templateUrl: './google-pay-page.html',
  imports: [LogoComponent, RouterLink],
})
export class GooglePayPage implements OnInit, OnDestroy {
  router = inject(Router);

  readonly containerId = GOOGLE_PAY_CONTAINER_ID;

  sdk: OnlinePaymentSdk | null = null;
  paymentProduct: PaymentProduct | null = null;
  paymentContext: PaymentContextWithAmount | null = StorageService.getPaymentContext();

  errorMessage = signal('');
  isMounted = signal(false);
  paymentResult = signal<GooglePayPaymentResult | null>(null);

  private googlePay: GooglePayInstance | null = null;
  // With authorizePayment the token arrives there, not in paymentSuccess.
  private encryptedPaymentData: string | undefined;
  private isActive = true;

  constructor(private loader: LoaderService) {}

  ngOnInit() {
    this.initData().catch((error: SdkError) =>
      this.errorMessage.set(
        GooglePayUtility.isNotAvailable(error) ? 'Google Pay is not available.' : error.message,
      ),
    );
  }

  ngOnDestroy() {
    this.isActive = false;
    this.googlePay?.unmount();
  }

  async initData(): Promise<void> {
    this.loader.show();

    try {
      this.sdk = init(StorageService.getSessionData()!);
      this.paymentProduct = await PaymentProductService.getPaymentProduct(
        this.sdk,
        Number(StorageService.getPaymentProductId()!),
        this.paymentContext!,
      );

      if (!this.paymentProduct) {
        void this.router.navigate(['/payment']);
        return;
      }

      const googlePay = await this.sdk
        .googlePay(this.paymentContext!)
        .config(
          GooglePayUtility.createConfig(this.paymentContext!.amountOfMoney.amount, (result) => {
            this.encryptedPaymentData = result.encryptedPaymentData;
          }),
        )
        .on('paymentSuccess', (result) => {
          this.errorMessage.set('');
          this.paymentResult.set(result);
        })
        .on('paymentError', (error) => this.errorMessage.set(error.message))
        .mount(GOOGLE_PAY_CONTAINER_ID);

      if (!this.isActive) {
        googlePay.unmount();
        return;
      }

      this.googlePay = googlePay;
      this.isMounted.set(true);
    } finally {
      this.loader.hide();
    }
  }

  async continuePayment() {
    // With authorizePayment the token arrives there, not in paymentSuccess.
    const paymentResult = this.paymentResult();
    const encryptedPaymentData = paymentResult?.encryptedPaymentData ?? this.encryptedPaymentData;

    if (!this.sdk || !this.paymentProduct || !paymentResult || !encryptedPaymentData) {
      return;
    }

    const paymentRequest = new PaymentRequest(this.paymentProduct);

    paymentRequest.setValue('encryptedPaymentData', encryptedPaymentData);

    if (!paymentRequest.validate().isValid) {
      this.errorMessage.set('The Google Pay payment data is not valid.');
      return;
    }

    try {
      await EncryptionService.encrypt(this.sdk, paymentRequest);
      StorageService.setPaymentRequest(paymentRequest, paymentResult.total);
      void this.router.navigate(['/payment/finalize']);
    } catch (error) {
      this.errorMessage.set((error as SdkError).message);
    }
  }

  formatAddress(address: GooglePayAddress) {
    return GooglePayUtility.formatAddress(address);
  }

  formatTotal(amount: number) {
    return NumberFormatter.formatAmount(
      this.paymentContext?.amountOfMoney.currencyCode ?? 'EUR',
      amount,
    );
  }

  getFormattedAmount() {
    return NumberFormatter.formatAmount(
      this.paymentContext?.amountOfMoney.currencyCode ?? 'EUR',
      this.paymentContext?.amountOfMoney.amount ?? 0,
    );
  }

  getCurrency() {
    return this.paymentContext?.amountOfMoney.currencyCode;
  }
}
