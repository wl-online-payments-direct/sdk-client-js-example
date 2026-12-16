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
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLoader } from '../../components/Loader/Loader.tsx';
import {
    type AccountOnFile,
    init,
    type OnlinePaymentSdk,
    type PaymentContextWithAmount,
    PaymentProduct,
    type SessionData
} from 'onlinepayments-sdk-client-js';
import StorageService from '@shared/services/StorageService';
import NumberFormatter from '@shared/utilities/NumberFormatter';
import Logo from '../../components/Logo/Logo.tsx';
import Input from '../../components/FormFields/Input/Input.tsx';
import translations from '../../translations/translations.ts';
import PaymentRequestUtility from '@shared/utilities/PaymentRequestUtility';
import PaymentProductService from '@shared/services/PaymentProductService.ts';

type AccountOnFileField = 'expiryDate' | 'cardholderName';

const ACCOUNT_ON_FILE_FIELDS: AccountOnFileField[] = ['expiryDate', 'cardholderName'];

const AccountOnFilePage = () => {
    const navigate = useNavigate();
    const sdk = useRef<OnlinePaymentSdk>(null);

    const { show, hide } = useLoader();

    const [paymentContext, setPaymentContext] = useState<PaymentContextWithAmount>();
    const [paymentProduct, setPaymentProduct] = useState<PaymentProduct>();

    const [accountOnFile, setAccountOnFile] = useState<AccountOnFile>();
    const [cvv, setCvv] = useState<string>();
    const [error, setError] = useState(false);
    const [writableFields, setWritableFields] = useState<AccountOnFileField[]>([]);
    const [values, setValues] = useState<Record<AccountOnFileField, string>>({ expiryDate: '', cardholderName: '' });
    const [fieldErrors, setFieldErrors] = useState<Record<AccountOnFileField, boolean>>({
        expiryDate: false,
        cardholderName: false
    });
    const [errorMessage, setErrorMessage] = useState('');

    const [isLoading, setIsLoading] = useState(true);

    const hasField = (id: string) => !!paymentProduct?.fields.find((field) => field.id === id);

    const getMaskedValue = (key: string, value?: string) => {
        const paymentRequest = PaymentRequestUtility.get(paymentProduct, key, value);

        return paymentRequest?.getField(key).getMaskedValue() ?? value ?? '';
    };

    useEffect(() => {
        const initData = async () => {
            show();

            const sessionData = StorageService.getSessionData();
            const paymentContext = StorageService.getPaymentContext();

            if (!sessionData || !paymentContext) {
                hide();
                navigate('/');
                return;
            }

            sdk.current = init(sessionData);
            setPaymentContext(paymentContext);

            const accountOnFileId = StorageService.getAccountOnFileId();
            const paymentProductId = StorageService.getPaymentProductId();

            if (!accountOnFileId || !paymentProductId) {
                hide();
                navigate('/payment');
                return;
            }

            sdk.current = init(sessionData as SessionData);

            const product = await PaymentProductService.getPaymentProduct(
                sdk.current,
                Number(paymentProductId),
                paymentContext
            );

            if (!product) {
                hide();
                navigate('/payment');
                return;
            }

            setPaymentProduct(product);
            hide();
        };

        initData().catch((error) => console.error(error));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!paymentProduct) {
            return;
        }

        setIsLoading(false);

        const accountOnFileId = StorageService.getAccountOnFileId();
        if (accountOnFileId) {
            const selectedAccountOnFile = paymentProduct.accountsOnFile.find((aof) => aof.id === accountOnFileId);

            setAccountOnFile(selectedAccountOnFile);
            setWritableFields(
                ACCOUNT_ON_FILE_FIELDS.filter((field) => hasField(field) && !!selectedAccountOnFile?.isWritable(field))
            );
            setValues({
                expiryDate: getMaskedValue('expiryDate', selectedAccountOnFile?.getValue('expiryDate')),
                cardholderName: selectedAccountOnFile?.getValue('cardholderName') ?? ''
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [paymentProduct]);

    const handleChangeField = (key: AccountOnFileField, value: string) => {
        const field = PaymentRequestUtility.get(paymentProduct, key, value)?.getField(key);

        setValues((prev) => ({ ...prev, [key]: field?.getMaskedValue() ?? value }));
        setFieldErrors((prev) => ({ ...prev, [key]: !field?.validate().isValid }));
    };

    const handleChangeCvv = (value: string, key: string) => {
        const paymentRequest = PaymentRequestUtility.get(paymentProduct, key, value);

        const maskedCvv = paymentRequest?.getField(key).getMaskedValue();
        if (!paymentRequest?.getField(key).validate().isValid) {
            setError(true);
        } else {
            setError(false);
        }

        setCvv(maskedCvv);
    };

    const handleProcessPayment = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();

        const paymentRequest = PaymentRequestUtility.get(paymentProduct);
        if (!paymentRequest || !accountOnFile || !paymentProduct) {
            return;
        }

        paymentRequest.setAccountOnFile(accountOnFile);

        if (hasField('cvv')) {
            paymentRequest.setValue('cvv', cvv ?? '');
        }

        writableFields
            .filter((field) => values[field] !== getMaskedValue(field, accountOnFile.getValue(field)))
            .forEach((field) => paymentRequest.setValue(field, values[field]));

        const validationResult = paymentRequest.validate();
        if (!validationResult.isValid) {
            setErrorMessage(
                'Errors: ' +
                    validationResult.errors
                        .map((error) => `${error.paymentProductFieldId}: ${error.errorMessage}`)
                        .join(', ')
            );
            return;
        }

        setErrorMessage('');

        StorageService.setPaymentRequest(paymentRequest);

        StorageService.setCardPaymentSpecificData({
            token: accountOnFile.id,
            cvv: cvv ?? '',
            paymentProductId: paymentProduct.id
        });

        navigate('/payment/finalize');
    };

    return (
        <div className='page flex column center'>
            <Logo />
            <h1 className='m-0'>{translations.pay_with_a_credit_card}</h1>
            <p className='self-start m-0'>
                <strong>
                    {translations.total_amount}{' '}
                    {paymentContext &&
                        paymentContext.amountOfMoney.currencyCode &&
                        paymentContext.amountOfMoney.currencyCode &&
                        NumberFormatter.formatAmount(
                            paymentContext.amountOfMoney.currencyCode,
                            paymentContext.amountOfMoney.amount
                        )}{' '}
                    {paymentContext?.amountOfMoney?.currencyCode}
                </strong>
            </p>
            <p className='self-start m-0'>
                {translations.selected_card_type} {paymentProduct?.label}
            </p>
            <Link to='/payment' className='button link self-start'>
                {translations.back_to_payment_method_selection}
            </Link>
            <form className={`form form-max-height ${!isLoading ? '' : 'invisible'}`} onSubmit={handleProcessPayment}>
                <Input
                    id='cardNumber'
                    type='text'
                    label={translations.card_number}
                    value={accountOnFile?.label ?? ''}
                    disabled={true}
                    required={true}
                />
                <div className='flex row'>
                    <Input
                        id='expiryDate'
                        type='text'
                        label={translations.expiry_date}
                        value={values.expiryDate}
                        onChange={(value) => handleChangeField('expiryDate', value)}
                        disabled={!writableFields.includes('expiryDate')}
                        required={true}
                        fieldAttrs={{ className: fieldErrors.expiryDate ? 'error' : '' }}
                    />
                    {hasField('cvv') && (
                        <Input
                            id='cvv'
                            value={cvv}
                            onChange={(value) => handleChangeCvv(value, 'cvv')}
                            label={translations.security_code}
                            type='number'
                            required={true}
                            fieldAttrs={{ step: '1', className: error ? 'error' : '' }}
                        />
                    )}
                </div>
                <Input
                    id='cardholderName'
                    type='text'
                    label={translations.cardholder_name}
                    value={values.cardholderName}
                    onChange={(value) => handleChangeField('cardholderName', value)}
                    disabled={!writableFields.includes('cardholderName')}
                    required={true}
                    fieldAttrs={{ className: fieldErrors.cardholderName ? 'error' : '' }}
                />
                <button className='button primary' type='submit'>
                    {translations.pay_now}
                </button>
            </form>
            <div id='error' className='error'>
                {errorMessage}
            </div>
        </div>
    );
};

export default AccountOnFilePage;
