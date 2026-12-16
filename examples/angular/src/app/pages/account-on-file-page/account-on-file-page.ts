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
import { Component, effect, ElementRef, inject, signal, ViewChild } from '@angular/core';
import {
  AccountOnFile,
  init,
  OnlinePaymentSdk,
  PaymentContextWithAmount,
  PaymentProduct,
} from 'onlinepayments-sdk-client-js';
import StorageService from '@shared/services/StorageService';
import PaymentRequestUtility from '@shared/utilities/PaymentRequestUtility';
import { Router, RouterLink } from '@angular/router';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { FormInput } from '../../components/form-elements/input/input';
import { LogoComponent } from '../../components/logo/logo';
import NumberFormatter from '@shared/utilities/NumberFormatter';
import { PaymentValidation } from '../../utilities/payment-validation';
import PaymentProductService from '@shared/services/PaymentProductService';
import { LoaderService } from '../../services/loader-service';

type AccountOnFilePaymentForm = {
  cardNumber: FormControl<string>;
  cvv: FormControl<string>;
  expiryDate: FormControl<string>;
  cardholderName: FormControl<string>;
};

type AccountOnFileField = 'expiryDate' | 'cardholderName';

const ACCOUNT_ON_FILE_FIELDS: AccountOnFileField[] = ['expiryDate', 'cardholderName'];

@Component({
  selector: 'app-account-on-file-selection-page',
  imports: [FormInput, FormsModule, LogoComponent, ReactiveFormsModule, RouterLink],
  templateUrl: './account-on-file-page.html',
  standalone: true,
})
export class AccountOnFilePage {
  router = inject(Router);

  @ViewChild('accountOnFileFormRef', { read: ElementRef })
  accountOnFileFormRef!: ElementRef<HTMLFormElement>;

  sdk: OnlinePaymentSdk | null = null;
  accountOnFile = signal<AccountOnFile | undefined>(undefined);
  paymentProduct: PaymentProduct | null = null;

  paymentContext: PaymentContextWithAmount | null = StorageService.getPaymentContext();

  isLoading: boolean = true;

  writableFields: AccountOnFileField[] = [];

  errorMessage = signal('');

  form = new FormGroup<AccountOnFilePaymentForm>({
    cvv: new FormControl('', { nonNullable: true }),
    cardholderName: new FormControl({ value: '', disabled: true }, { nonNullable: true }),
    expiryDate: new FormControl({ value: '', disabled: true }, { nonNullable: true }),
    cardNumber: new FormControl({ value: '', disabled: true }, { nonNullable: true }),
  });

  setupValidators() {
    const fields = ['cvv', ...this.writableFields];
    PaymentValidation.applyValidators(this.form, this.paymentProduct, fields);
  }

  setupWritableFields() {
    const accountOnFile = this.accountOnFile();

    this.writableFields = ACCOUNT_ON_FILE_FIELDS.filter(
      (field) => this.hasField(field) && !!accountOnFile?.isWritable(field),
    );

    this.writableFields.forEach((field) => this.form.controls[field].enable());
  }

  constructor(private loader: LoaderService) {
    effect(() => {
      this.form.patchValue({
        cardNumber: this.getCardNumber(),
        cardholderName: this.getCardholderName(),
        expiryDate: this.getExpiryDate(),
      });
    });
  }

  async initData(): Promise<void> {
    this.loader.show();
    this.sdk = init(StorageService.getSessionData()!);

    this.paymentProduct = await PaymentProductService.getPaymentProduct(
      this.sdk,
      Number(StorageService.getPaymentProductId()!),
      StorageService.getPaymentContext()!,
    );

    if (!this.paymentProduct) {
      void this.router.navigate(['/payment']);
      return;
    }

    const aofId = StorageService.getAccountOnFileId();
    this.accountOnFile.set(this.paymentProduct?.accountsOnFile.find((aof) => aof.id === aofId));

    this.setupWritableFields();
    this.setupValidators();

    this.isLoading = false;
    this.loader.hide();
  }

  ngOnInit() {
    this.initData().catch((error) => console.log(error));
  }

  ngOnDestroy() {
    StorageService.clearItem('accountOnFileId');
  }

  handleProcessPayment() {
    this.accountOnFileFormRef.nativeElement.reportValidity();

    const accountOnFile = this.accountOnFile();
    const paymentRequest = PaymentRequestUtility.get(this.paymentProduct ?? undefined);
    if (!paymentRequest || !accountOnFile || !this.paymentProduct) {
      return;
    }

    paymentRequest.setAccountOnFile(accountOnFile);

    const values = this.form.getRawValue();
    if (this.hasField('cvv')) {
      paymentRequest.setValue('cvv', values.cvv);
    }

    const accountOnFileValues = {
      expiryDate: this.getExpiryDate(),
      cardholderName: this.getCardholderName(),
    };

    this.writableFields
      .filter((field) => values[field] !== accountOnFileValues[field])
      .forEach((field) => paymentRequest.setValue(field, values[field]));

    const validationResult = paymentRequest.validate();
    if (!validationResult.isValid) {
      this.errorMessage.set(
        'Errors: ' +
          validationResult.errors
            .map((error) => `${error.paymentProductFieldId}: ${error.errorMessage}`)
            .join(', '),
      );
      return;
    }

    this.errorMessage.set('');

    StorageService.setPaymentRequest(paymentRequest);

    StorageService.setCardPaymentSpecificData({
      token: accountOnFile.id,
      cvv: values.cvv,
      paymentProductId: this.paymentProduct.id,
    });

    void this.router.navigate(['payment/finalize']);
  }

  getCardNumber() {
    return this.accountOnFile()?.label ?? '';
  }

  getCardholderName() {
    return this.accountOnFile()?.getValue('cardholderName') ?? '';
  }

  getExpiryDate() {
    const paymentRequest = PaymentRequestUtility.get(
      this.paymentProduct ?? undefined,
      'expiryDate',
      this.accountOnFile()?.getValue('expiryDate'),
    );

    return paymentRequest?.getField('expiryDate').getMaskedValue() ?? '';
  }

  getFormattedAmount() {
    return NumberFormatter.formatAmount(
      this.paymentContext?.amountOfMoney.currencyCode ?? 'EUR',
      this.paymentContext?.amountOfMoney.amount ?? 1000,
    );
  }

  getCurrency() {
    return this.paymentContext?.amountOfMoney.currencyCode;
  }

  hasField(id: string): boolean {
    return !!this.paymentProduct?.getField(id);
  }
}
